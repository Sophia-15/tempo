package lichess

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const (
	defaultBaseURL    = "https://lichess.org/api"
	userAgent         = "Tempo/1.0 (chess study app)"
	maxProfileBody    = 2 << 20  // 2 MiB cap for user profile
	maxGamesBody      = 32 << 20 // 32 MiB cap per NDJSON export
	minLichessSinceMs = int64(1356998400000)
	maxGamesPerReq    = 500
	standardPerfTypes = "ultraBullet,bullet,blitz,rapid,classical,correspondence"
)

var (
	ErrMissing  = errors.New("lichess user not found")
	ErrLimited  = errors.New("lichess rate limited")
	ErrUpstream = errors.New("lichess upstream error")
	ErrInvalid  = errors.New("invalid lichess username or parameters")

	usernameRe = regexp.MustCompile(`^[a-z0-9_-]{2,50}$`)
)

// Client talks strictly to https://lichess.org/api with SSRF protections
// (hardcoded host, strict parameter validation, redirects disabled, bounded response body).
type Client struct {
	baseURL    string
	httpClient *http.Client
}

func NewClient() *Client {
	return &Client{
		baseURL: defaultBaseURL,
		httpClient: &http.Client{
			Timeout: 60 * time.Second,
			// Disable redirects to guarantee zero SSRF pivot to local/private networks.
			CheckRedirect: func(*http.Request, []*http.Request) error {
				return http.ErrUseLastResponse
			},
		},
	}
}

// NewClientWithBaseURL is intended for tests pointing at an httptest.Server.
func NewClientWithBaseURL(baseURL string, hc *http.Client) *Client {
	if hc == nil {
		hc = &http.Client{Timeout: 10 * time.Second}
	}
	return &Client{
		baseURL:    strings.TrimRight(baseURL, "/"),
		httpClient: hc,
	}
}

func NormalizeUsername(raw string) (string, error) {
	u := strings.ToLower(strings.TrimSpace(raw))
	if !usernameRe.MatchString(u) {
		return "", ErrInvalid
	}
	return u, nil
}

type Profile struct {
	ID       string `json:"id"`
	Username string `json:"username"`
	Disabled bool   `json:"disabled,omitempty"`
}

type GamePlayerUser struct {
	Name string `json:"name"`
	ID   string `json:"id"`
}

type GamePlayer struct {
	User    *GamePlayerUser `json:"user,omitempty"`
	Rating  *int            `json:"rating,omitempty"`
	AILevel *int            `json:"aiLevel,omitempty"`
}

type GameOpening struct {
	ECO  string `json:"eco"`
	Name string `json:"name"`
	Ply  int    `json:"ply"`
}

type GameClock struct {
	Initial   int `json:"initial"`
	Increment int `json:"increment"`
}

type GameEntry struct {
	ID         string `json:"id"`
	Rated      bool   `json:"rated"`
	Variant    string `json:"variant"`
	Speed      string `json:"speed"`
	Perf       string `json:"perf"`
	CreatedAt  int64  `json:"createdAt"`
	LastMoveAt int64  `json:"lastMoveAt"`
	Status     string `json:"status"`
	Winner     string `json:"winner,omitempty"`
	Players    struct {
		White GamePlayer `json:"white"`
		Black GamePlayer `json:"black"`
	} `json:"players"`
	Opening    *GameOpening `json:"opening,omitempty"`
	Clock      *GameClock   `json:"clock,omitempty"`
	InitialFen string       `json:"initialFen,omitempty"`
	PGN        string       `json:"pgn"`
}

func (c *Client) FetchProfile(ctx context.Context, username string) (*Profile, error) {
	body, _, err := c.FetchPublicUserRaw(ctx, username)
	if err != nil {
		return nil, err
	}
	var out Profile
	if err := json.Unmarshal(body, &out); err != nil {
		return nil, fmt.Errorf("%w: decode json: %v", ErrUpstream, err)
	}
	if out.Username == "" {
		u, _ := NormalizeUsername(username)
		out.Username = u
	}
	return &out, nil
}

// FetchGames fetches up to maxGames standard chess games in NDJSON format.
func (c *Client) FetchGames(ctx context.Context, username string, maxGames int, sinceMs, untilMs int64) ([]GameEntry, error) {
	body, _, err := c.FetchPublicGamesRaw(ctx, username, maxGames, sinceMs, untilMs)
	if err != nil {
		return nil, err
	}
	if len(bytes.TrimSpace(body)) == 0 {
		return nil, nil
	}

	sc := bufio.NewScanner(bytes.NewReader(body))
	sc.Buffer(make([]byte, 64*1024), 2*1024*1024)

	var entries []GameEntry
	for sc.Scan() {
		line := bytes.TrimSpace(sc.Bytes())
		if len(line) == 0 {
			continue
		}
		var entry GameEntry
		if err := json.Unmarshal(line, &entry); err != nil {
			return nil, fmt.Errorf("%w: decode ndjson: %v", ErrUpstream, err)
		}
		entries = append(entries, entry)
	}
	if err := sc.Err(); err != nil {
		return nil, fmt.Errorf("%w: scan ndjson: %v", ErrUpstream, err)
	}
	return entries, nil
}

// FetchPublicUserRaw proxies GET /api/user/{username} (anti-SSRF allowlisted for Guest mode).
func (c *Client) FetchPublicUserRaw(ctx context.Context, username string) ([]byte, int, error) {
	u, err := NormalizeUsername(username)
	if err != nil {
		return nil, http.StatusBadRequest, ErrInvalid
	}
	return c.doGet(ctx, c.baseURL+"/user/"+u, "application/json", maxProfileBody, false)
}

// FetchPublicGamesRaw proxies GET /api/games/user/{username} with strictly validated parameters.
func (c *Client) FetchPublicGamesRaw(ctx context.Context, username string, maxGames int, sinceMs, untilMs int64) ([]byte, int, error) {
	u, err := NormalizeUsername(username)
	if err != nil {
		return nil, http.StatusBadRequest, ErrInvalid
	}
	if maxGames < 0 || maxGames > maxGamesPerReq {
		return nil, http.StatusBadRequest, ErrInvalid
	}
	if maxGames == 0 {
		maxGames = 100
	}
	if sinceMs != 0 && sinceMs < minLichessSinceMs {
		sinceMs = 0
	}
	if untilMs != 0 && untilMs < minLichessSinceMs {
		return nil, http.StatusBadRequest, ErrInvalid
	}

	q := url.Values{}
	q.Set("pgnInJson", "true")
	q.Set("opening", "true")
	q.Set("clocks", "false")
	q.Set("evals", "false")
	q.Set("ongoing", "false")
	q.Set("finished", "true")
	q.Set("perfType", standardPerfTypes)
	q.Set("sort", "dateDesc")
	q.Set("max", strconv.Itoa(maxGames))
	if sinceMs > 0 {
		q.Set("since", strconv.FormatInt(sinceMs, 10))
	}
	if untilMs > 0 {
		q.Set("until", strconv.FormatInt(untilMs, 10))
	}

	endpoint := c.baseURL + "/games/user/" + u + "?" + q.Encode()
	return c.doGet(ctx, endpoint, "application/x-ndjson", maxGamesBody, true)
}

func (c *Client) doGet(ctx context.Context, endpoint, accept string, limit int64, allowNDJSON bool) ([]byte, int, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, http.StatusBadGateway, ErrUpstream
	}
	req.Header.Set("User-Agent", userAgent)
	req.Header.Set("Accept", accept)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, http.StatusBadGateway, ErrUpstream
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusNotFound {
		return nil, http.StatusNotFound, ErrMissing
	}
	if resp.StatusCode == http.StatusTooManyRequests {
		return nil, http.StatusTooManyRequests, ErrLimited
	}
	if resp.StatusCode != http.StatusOK {
		return nil, http.StatusBadGateway, ErrUpstream
	}

	ct := strings.ToLower(resp.Header.Get("Content-Type"))
	if allowNDJSON {
		if ct != "" && !strings.Contains(ct, "ndjson") && !strings.Contains(ct, "json") {
			return nil, http.StatusBadGateway, ErrUpstream
		}
	} else {
		if !strings.Contains(ct, "application/json") {
			return nil, http.StatusBadGateway, ErrUpstream
		}
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, limit))
	if err != nil {
		return nil, http.StatusBadGateway, ErrUpstream
	}
	return body, http.StatusOK, nil
}
