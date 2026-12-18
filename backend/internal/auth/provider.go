package auth

import (
	"context"
	"errors"
	"fmt"
	"sync"

	"github.com/coreos/go-oidc/v3/oidc"
	"golang.org/x/oauth2"
	"golang.org/x/oauth2/google"

	"github.com/sophia/tempo-chess/backend/internal/config"
)

const googleIssuerURL = "https://accounts.google.com"

// ExternalIdentity holds verified claims returned by an OIDC/OAuth2 provider.
type ExternalIdentity struct {
	Provider      string
	Subject       string
	Email         string
	EmailVerified bool
	Name          string
	AvatarURL     string
}

// IdentityProvider abstracts an OIDC/OAuth2 provider for production and deterministic testing.
type IdentityProvider interface {
	Name() string
	AuthCodeURL(state, nonce, codeChallenge string) string
	ExchangeAndVerify(ctx context.Context, code, codeVerifier, expectedNonce string) (*ExternalIdentity, error)
}

// GoogleProvider implements OIDC + OAuth 2.0 Authorization Code with PKCE (S256) for Google.
// OIDC discovery is initialized lazily so the server can still boot offline on Termux.
type GoogleProvider struct {
	oauthCfg *oauth2.Config

	mu       sync.Mutex
	verifier *oidc.IDTokenVerifier
}

// NewGoogleProvider constructs a Google OIDC provider from Config.
// Returns nil when Google OAuth credentials are not configured.
func NewGoogleProvider(cfg *config.Config) *GoogleProvider {
	if !cfg.GoogleOAuthEnabled() {
		return nil
	}
	return &GoogleProvider{
		oauthCfg: &oauth2.Config{
			ClientID:     cfg.GoogleClientID,
			ClientSecret: cfg.GoogleClientSecret,
			RedirectURL:  cfg.GoogleRedirectURL,
			Endpoint:     google.Endpoint,
			Scopes:       []string{oidc.ScopeOpenID, "profile", "email"},
		},
	}
}

func (g *GoogleProvider) Name() string { return "google" }

func (g *GoogleProvider) AuthCodeURL(state, nonce, codeChallenge string) string {
	return g.oauthCfg.AuthCodeURL(
		state,
		oauth2.SetAuthURLParam("code_challenge", codeChallenge),
		oauth2.SetAuthURLParam("code_challenge_method", "S256"),
		oauth2.SetAuthURLParam("nonce", nonce),
		oauth2.SetAuthURLParam("prompt", "select_account"),
	)
}

func (g *GoogleProvider) getVerifier(ctx context.Context) (*oidc.IDTokenVerifier, error) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.verifier != nil {
		return g.verifier, nil
	}
	provider, err := oidc.NewProvider(ctx, googleIssuerURL)
	if err != nil {
		return nil, fmt.Errorf("google oidc discovery: %w", err)
	}
	g.verifier = provider.Verifier(&oidc.Config{
		ClientID: g.oauthCfg.ClientID,
	})
	return g.verifier, nil
}

func (g *GoogleProvider) ExchangeAndVerify(ctx context.Context, code, codeVerifier, expectedNonce string) (*ExternalIdentity, error) {
	verifier, err := g.getVerifier(ctx)
	if err != nil {
		return nil, err
	}

	token, err := g.oauthCfg.Exchange(
		ctx,
		code,
		oauth2.SetAuthURLParam("code_verifier", codeVerifier),
	)
	if err != nil {
		return nil, fmt.Errorf("google oauth exchange: %w", err)
	}

	rawIDToken, ok := token.Extra("id_token").(string)
	if !ok || rawIDToken == "" {
		return nil, errors.New("google oauth response missing id_token")
	}

	idToken, err := verifier.Verify(ctx, rawIDToken)
	if err != nil {
		return nil, fmt.Errorf("google id_token verification failed: %w", err)
	}
	if idToken.Nonce == "" || idToken.Nonce != expectedNonce {
		return nil, errors.New("google id_token nonce mismatch")
	}

	var claims struct {
		Subject       string `json:"sub"`
		Email         string `json:"email"`
		EmailVerified bool   `json:"email_verified"`
		Name          string `json:"name"`
		GivenName     string `json:"given_name"`
		Picture       string `json:"picture"`
	}
	if err := idToken.Claims(&claims); err != nil {
		return nil, fmt.Errorf("google id_token claims: %w", err)
	}
	if claims.Subject == "" || claims.Email == "" {
		return nil, errors.New("google id_token missing required subject or email")
	}

	displayName := claims.GivenName
	if displayName == "" {
		displayName = claims.Name
	}

	return &ExternalIdentity{
		Provider:      "google",
		Subject:       claims.Subject,
		Email:         claims.Email,
		EmailVerified: claims.EmailVerified,
		Name:          displayName,
		AvatarURL:     claims.Picture,
	}, nil
}
