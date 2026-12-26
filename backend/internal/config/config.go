package config

import (
	"bufio"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"net/netip"
	"net/url"
	"os"
	"strings"
)

// Config holds validated runtime configuration for the Tempo backend.
type Config struct {
	Addr           string
	DBPath         string
	Env            string
	PublicOrigin   string
	AllowedOrigins map[string]struct{}
	CookieSecure   bool
	TrustedProxies []netip.Prefix
	StaticDir      string

	// Security keys (32 bytes each). Never log these fields.
	SessionPepper  []byte
	EncryptionKey  []byte
	EphemeralKeys  bool // true when dev mode generated temporary in-memory keys
	EnvFileWarning string

	// Google OAuth 2.0 / OIDC
	GoogleClientID     string
	GoogleClientSecret string
	GoogleRedirectURL  string
	AllowedEmails      map[string]struct{}

	// Optional AI puzzle coach (default: Gemini AI Studio). Never log AIAPIKey.
	AIProvider string // gemini | groq | openai | openrouter
	AIAPIKey   string
	AIModel    string
	AIBaseURL  string
}

// IsProduction returns true when TEMPO_ENV=production.
func (c *Config) IsProduction() bool {
	return c.Env == "production"
}

// GoogleOAuthEnabled returns true when Google OAuth credentials are configured.
func (c *Config) GoogleOAuthEnabled() bool {
	return c.GoogleClientID != "" && c.GoogleClientSecret != "" && c.GoogleRedirectURL != ""
}

// AIEnabled returns true when an AI provider API key is configured.
func (c *Config) AIEnabled() bool {
	return c.AIAPIKey != ""
}

// EmailAllowed checks the personal-server email allowlist.
// When TEMPO_ALLOWED_EMAILS is empty, all verified Google emails are permitted.
func (c *Config) EmailAllowed(email string) bool {
	if len(c.AllowedEmails) == 0 {
		return true
	}
	_, ok := c.AllowedEmails[strings.ToLower(strings.TrimSpace(email))]
	return ok
}

// Load reads an optional .env file (checking its permissions) and validates all env vars.
func Load(envFile string) (*Config, error) {
	var envWarning string
	if envFile != "" {
		warn, err := loadDotEnv(envFile)
		if err != nil {
			return nil, err
		}
		envWarning = warn
	}

	env := strings.ToLower(getEnv("TEMPO_ENV", "development"))
	if env != "development" && env != "production" {
		return nil, fmt.Errorf("config: TEMPO_ENV must be 'development' or 'production', got %q", env)
	}

	addr := getEnv("TEMPO_ADDR", "127.0.0.1:8080")
	dbPath := getEnv("TEMPO_DB_PATH", "./data/tempo.db")
	publicOrigin := strings.TrimRight(getEnv("TEMPO_PUBLIC_ORIGIN", "http://localhost:5173"), "/")
	if err := validateOrigin(publicOrigin); err != nil {
		return nil, fmt.Errorf("config: TEMPO_PUBLIC_ORIGIN: %w", err)
	}

	allowedOrigins := map[string]struct{}{publicOrigin: {}}
	if raw := strings.TrimSpace(os.Getenv("TEMPO_ALLOWED_ORIGINS")); raw != "" {
		for _, item := range strings.Split(raw, ",") {
			o := strings.TrimRight(strings.TrimSpace(item), "/")
			if o == "" {
				continue
			}
			if err := validateOrigin(o); err != nil {
				return nil, fmt.Errorf("config: TEMPO_ALLOWED_ORIGINS entry %q: %w", o, err)
			}
			allowedOrigins[o] = struct{}{}
		}
	}

	cookieSecure := strings.EqualFold(getEnv("TEMPO_COOKIE_SECURE", ""), "true")
	if env == "production" && strings.HasPrefix(publicOrigin, "https://") {
		cookieSecure = true
	}

	var trustedProxies []netip.Prefix
	if raw := strings.TrimSpace(os.Getenv("TEMPO_TRUSTED_PROXIES")); raw != "" {
		for _, item := range strings.Split(raw, ",") {
			s := strings.TrimSpace(item)
			if s == "" {
				continue
			}
			if !strings.Contains(s, "/") {
				ip, err := netip.ParseAddr(s)
				if err != nil {
					return nil, fmt.Errorf("config: invalid TEMPO_TRUSTED_PROXIES entry %q: %w", s, err)
				}
				bits := 32
				if ip.Is6() {
					bits = 128
				}
				trustedProxies = append(trustedProxies, netip.PrefixFrom(ip, bits))
				continue
			}
			pfx, err := netip.ParsePrefix(s)
			if err != nil {
				return nil, fmt.Errorf("config: invalid TEMPO_TRUSTED_PROXIES CIDR %q: %w", s, err)
			}
			trustedProxies = append(trustedProxies, pfx)
		}
	}

	pepper, ephemeralPepper, err := loadKey32("TEMPO_SESSION_PEPPER", env == "production")
	if err != nil {
		return nil, err
	}
	encKey, ephemeralEnc, err := loadKey32("TEMPO_ENCRYPTION_KEY", env == "production")
	if err != nil {
		return nil, err
	}

	if env == "production" && envWarning != "" {
		return nil, fmt.Errorf("config: %s (refusing to start in production with world/group-readable .env)", envWarning)
	}

	allowedEmails := map[string]struct{}{}
	if raw := strings.TrimSpace(os.Getenv("TEMPO_ALLOWED_EMAILS")); raw != "" {
		for _, item := range strings.Split(raw, ",") {
			email := strings.ToLower(strings.TrimSpace(item))
			if email != "" {
				allowedEmails[email] = struct{}{}
			}
		}
	}

	return &Config{
		Addr:               addr,
		DBPath:             dbPath,
		Env:                env,
		PublicOrigin:       publicOrigin,
		AllowedOrigins:     allowedOrigins,
		CookieSecure:       cookieSecure,
		TrustedProxies:     trustedProxies,
		StaticDir:          strings.TrimSpace(os.Getenv("TEMPO_STATIC_DIR")),
		SessionPepper:      pepper,
		EncryptionKey:      encKey,
		EphemeralKeys:      ephemeralPepper || ephemeralEnc,
		EnvFileWarning:     envWarning,
		GoogleClientID:     strings.TrimSpace(os.Getenv("TEMPO_GOOGLE_CLIENT_ID")),
		GoogleClientSecret: strings.TrimSpace(os.Getenv("TEMPO_GOOGLE_CLIENT_SECRET")),
		GoogleRedirectURL:  strings.TrimSpace(os.Getenv("TEMPO_GOOGLE_REDIRECT_URL")),
		AllowedEmails:      allowedEmails,
		AIProvider:         strings.ToLower(getEnv("TEMPO_AI_PROVIDER", "gemini")),
		AIAPIKey:           strings.TrimSpace(os.Getenv("TEMPO_AI_API_KEY")),
		AIModel:            strings.TrimSpace(os.Getenv("TEMPO_AI_MODEL")),
		AIBaseURL:          strings.TrimRight(strings.TrimSpace(os.Getenv("TEMPO_AI_BASE_URL")), "/"),
	}, nil
}

func loadKey32(envName string, required bool) ([]byte, bool, error) {
	raw := strings.TrimSpace(os.Getenv(envName))
	if raw == "" {
		if required {
			return nil, false, fmt.Errorf("config: %s is required in production (generate with: openssl rand -hex 32)", envName)
		}
		buf := make([]byte, 32)
		if _, err := rand.Read(buf); err != nil {
			return nil, false, fmt.Errorf("config: generate ephemeral %s: %w", envName, err)
		}
		return buf, true, nil
	}
	// Accept 64-char hex (32 raw bytes) directly, or derive 32 bytes via SHA-256 if >= 32 chars.
	if b, err := hex.DecodeString(raw); err == nil && len(b) >= 32 {
		return b[:32], false, nil
	}
	if len(raw) < 32 {
		return nil, false, fmt.Errorf("config: %s must be at least 32 characters (or 64 hex chars)", envName)
	}
	sum := sha256.Sum256([]byte(raw))
	return sum[:], false, nil
}

func validateOrigin(raw string) error {
	u, err := url.Parse(raw)
	if err != nil {
		return err
	}
	if (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || u.Path != "" {
		return errors.New("must be scheme://host[:port] with no path")
	}
	return nil
}

func getEnv(name, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(name)); v != "" {
		return v
	}
	return fallback
}

// loadDotEnv reads simple KEY=VALUE lines without overwriting already-exported env vars.
// It checks permissions and returns a warning if group/other bits are set.
func loadDotEnv(path string) (string, error) {
	info, err := os.Stat(path)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return "", nil
		}
		return "", fmt.Errorf("config: stat %s: %w", path, err)
	}
	var warning string
	if info.Mode().Perm()&0o077 != 0 {
		warning = fmt.Sprintf("%s has overly permissive mode %04o; run: chmod 600 %s", path, info.Mode().Perm(), path)
	}

	f, err := os.Open(path)
	if err != nil {
		return warning, fmt.Errorf("config: open %s: %w", path, err)
	}
	defer f.Close()

	sc := bufio.NewScanner(f)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		k, v, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		k = strings.TrimSpace(k)
		v = strings.TrimSpace(v)
		v = strings.Trim(v, `"'`)
		if k != "" && os.Getenv(k) == "" {
			_ = os.Setenv(k, v)
		}
	}
	return warning, sc.Err()
}
