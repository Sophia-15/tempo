package security_test

import (
	"bytes"
	"testing"
	"time"

	"golang.org/x/time/rate"

	"github.com/sophia/tempo-chess/backend/internal/platform/security"
)

func TestAESGCMRoundTripAndTamperDetection(t *testing.T) {
	key, err := security.RandomBytes(32)
	if err != nil {
		t.Fatalf("RandomBytes: %v", err)
	}
	plain := []byte("sensitive-oauth-refresh-token")

	sealed, err := security.EncryptAESGCM(plain, key)
	if err != nil {
		t.Fatalf("EncryptAESGCM: %v", err)
	}
	if bytes.Contains(sealed, plain) {
		t.Fatal("ciphertext must not contain plaintext")
	}

	got, err := security.DecryptAESGCM(sealed, key)
	if err != nil {
		t.Fatalf("DecryptAESGCM: %v", err)
	}
	if !bytes.Equal(got, plain) {
		t.Fatalf("round-trip mismatch: got %q want %q", got, plain)
	}

	// Tamper with a byte in the ciphertext.
	sealed[len(sealed)-1] ^= 0xff
	if _, err := security.DecryptAESGCM(sealed, key); err == nil {
		t.Fatal("expected tampered ciphertext to fail authentication")
	}
}

func TestCSRFAndPKCE(t *testing.T) {
	secret, _ := security.RandomBytes(32)
	tok := security.ComputeCSRFToken("sess-123", secret)
	if !security.VerifyCSRFToken(tok, "sess-123", secret) {
		t.Fatal("expected valid CSRF token to pass")
	}
	if security.VerifyCSRFToken(tok, "sess-999", secret) {
		t.Fatal("expected CSRF token bound to different session to fail")
	}

	// RFC 7636 Appendix B test vector for PKCE S256.
	verifier := "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
	want := "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
	if got := security.PKCEChallenge(verifier); got != want {
		t.Fatalf("PKCE S256 mismatch: got %q want %q", got, want)
	}
}

func TestKeyedRateLimiter(t *testing.T) {
	rl := security.NewKeyedRateLimiter(rate.Every(time.Minute), 2, time.Minute, 2)
	if !rl.Allow("127.0.0.1") || !rl.Allow("127.0.0.1") {
		t.Fatal("expected first 2 requests within burst to pass")
	}
	if rl.Allow("127.0.0.1") {
		t.Fatal("expected 3rd immediate request to be rate-limited")
	}
	if !rl.Allow("10.0.0.2") {
		t.Fatal("expected distinct IP to be allowed")
	}
	// Max entries cap = 2; a 3rd distinct IP should be rejected instead of growing RAM unboundedly.
	if rl.Allow("10.0.0.3") {
		t.Fatal("expected maxEntries cap to reject new IP")
	}
}
