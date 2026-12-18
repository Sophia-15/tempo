package chesscom

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"
)

const (
	defaultBaseURL = "https://api.chess.com/pub/player"
	userAgent      = "Tempo/1.0 (chess study app)"
	maxArchiveBody = 16 << 20 // 16 MiB cap per monthly archive
)

var (
	ErrMissing  = errors.New("chesscom user not found")
	ErrLimited  = errors.New("chesscom rate limited")
	ErrUpstream = errors.New("chesscom upstream error")
	ErrInvalid  = errors.New("invalid chesscom username or path")

	usernameRe   = regexp.MustCompile(`^[a-z0-9_-]{2,50}$`)
	monthPathRe  = regexp.MustCompile(`^\d{4}/(?:0[1-9]|1[0-2])$`)
	archiveEndRe = regexp.MustCompile(`/(\d{4}/(?:0[1-9]|1[0-2]))$`)
	publicPathRe = regexp.MustCompile(`^[a-z0-9_-]+(?:/games/(?:archives|\d{4}/(?:0[1-9]|1[0-2])))?$`)
)

// Client talks strictly to https://api.chess.com/pub/player with SSRF protections
// (hardcoded host, strict path regex, redirects disabled, bounded response body).
type Client struct {
	baseURL    string
	httpClient *http.Client
}

func NewClient() *Client {
	return &Client{
		baseURL: defaultBaseURL,
		httpClient: &http.Client{
			Timeout: 25 * time.Second,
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
	Username string `json:"username"`
}

type ArchivesResponse struct {
	Archives []string `json:"archives"`
}

type GameEntry struct {
	URL       string `json:"url"`
	EndTime   int64  `json:"end_time"`
	Rules     string `json:"rules"`
	TimeClass string `json:"time_class"`
	Rated     bool   `json:"rated"`
	PGN       string `json:"pgn"`
}

type MonthlyGamesResponse struct {
	Games []GameEntry `json:"games"`
}

func (c *Client) FetchProfile(ctx context.Context, username string) (*Profile, error) {
	u, err := NormalizeUsername(username)
	if err != nil {
		return nil, err
	}
	var out Profile
	if err := c.getJSON(ctx, u, &out); err != nil {
		return nil, err
	}
	if out.Username == "" {
		out.Username = u
	}
	return &out, nil
}

func (c *Client) FetchArchives(ctx context.Context, username string) ([]string, error) {
	u, err := NormalizeUsername(username)
	if err != nil {
		return nil, err
	}
	var out ArchivesResponse
	if err := c.getJSON(ctx, u+"/games/archives", &out); err != nil {
		return nil, err
	}
	return out.Archives, nil
}

func (c *Client) FetchMonth(ctx context.Context, username, month string) ([]GameEntry, error) {
	u, err := NormalizeUsername(username)
	if err != nil || !monthPathRe.MatchString(month) {
		return nil, ErrInvalid
	}
	var out MonthlyGamesResponse
	if err := c.getJSON(ctx, u+"/games/"+month, &out); err != nil {
		return nil, err
	}
	return out.Games, nil
}

// FetchPublicRaw proxies a strictly allowlisted public player/archive path (for Guest mode).
func (c *Client) FetchPublicRaw(ctx context.Context, relPath string) ([]byte, int, error) {
	relPath = strings.ToLower(strings.TrimSpace(relPath))
	if !publicPathRe.MatchString(relPath) {
		return nil, http.StatusBadRequest, ErrInvalid
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.baseURL+"/"+relPath, nil)
	if err != nil {
		return nil, http.StatusBadGateway, ErrUpstream
	}
	req.Header.Set("User-Agent", userAgent)
	req.Header.Set("Accept", "application/json")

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
	if !strings.Contains(resp.Header.Get("Content-Type"), "application/json") {
		return nil, http.StatusBadGateway, ErrUpstream
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxArchiveBody))
	if err != nil {
		return nil, http.StatusBadGateway, ErrUpstream
	}
	return body, http.StatusOK, nil
}

func (c *Client) getJSON(ctx context.Context, relPath string, dst any) error {
	body, _, err := c.FetchPublicRaw(ctx, relPath)
	if err != nil {
		return err
	}
	if err := json.Unmarshal(body, dst); err != nil {
		return fmt.Errorf("%w: decode json: %v", ErrUpstream, err)
	}
	return nil
}
