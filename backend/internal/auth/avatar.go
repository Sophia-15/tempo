package auth

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

const (
	maxAvatarBytes    = 512 << 10 // 512 KiB
	avatarCacheTTL    = time.Hour
	avatarCacheMaxLen = 64
)

var ErrAvatarUnavailable = errors.New("avatar unavailable")

type cachedAvatar struct {
	contentType string
	data        []byte
	sourceURL   string
	fetchedAt   time.Time
}

// AvatarProxy fetches and caches user avatars on the same origin so browsers
// enforcing COEP: require-corp (needed for Stockfish WASM) can render them safely.
type AvatarProxy struct {
	httpClient *http.Client
	mu         sync.Mutex
	cache      map[string]cachedAvatar
}

func NewAvatarProxy() *AvatarProxy {
	return &AvatarProxy{
		httpClient: &http.Client{
			Timeout: 10 * time.Second,
			CheckRedirect: func(*http.Request, []*http.Request) error {
				return http.ErrUseLastResponse
			},
		},
		cache: make(map[string]cachedAvatar),
	}
}

func isAllowedAvatarURL(raw string) bool {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Scheme != "https" || u.User != nil {
		return false
	}
	host := strings.ToLower(u.Hostname())
	return host == "lh3.googleusercontent.com" || strings.HasSuffix(host, ".googleusercontent.com")
}

func (p *AvatarProxy) Fetch(ctx context.Context, userID, rawURL string) (data []byte, contentType string, err error) {
	if !isAllowedAvatarURL(rawURL) {
		return nil, "", ErrAvatarUnavailable
	}

	now := time.Now()
	p.mu.Lock()
	if hit, ok := p.cache[userID]; ok && hit.sourceURL == rawURL && now.Sub(hit.fetchedAt) < avatarCacheTTL {
		p.mu.Unlock()
		return hit.data, hit.contentType, nil
	}
	p.mu.Unlock()

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, "", ErrAvatarUnavailable
	}
	req.Header.Set("Accept", "image/webp,image/png,image/jpeg,image/*")

	resp, err := p.httpClient.Do(req)
	if err != nil {
		return nil, "", ErrAvatarUnavailable
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, "", ErrAvatarUnavailable
	}
	ct := strings.ToLower(strings.TrimSpace(strings.Split(resp.Header.Get("Content-Type"), ";")[0]))
	if ct != "image/jpeg" && ct != "image/png" && ct != "image/webp" && ct != "image/gif" {
		return nil, "", ErrAvatarUnavailable
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, maxAvatarBytes+1))
	if err != nil || len(body) == 0 || len(body) > maxAvatarBytes {
		return nil, "", ErrAvatarUnavailable
	}

	p.mu.Lock()
	if len(p.cache) >= avatarCacheMaxLen {
		clear(p.cache)
	}
	p.cache[userID] = cachedAvatar{
		contentType: ct,
		data:        body,
		sourceURL:   rawURL,
		fetchedAt:   now,
	}
	p.mu.Unlock()

	return body, ct, nil
}
