package security

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
)

// RandomBytes returns n cryptographically secure random bytes.
func RandomBytes(n int) ([]byte, error) {
	if n <= 0 {
		return nil, errors.New("security: invalid random byte length")
	}
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return nil, fmt.Errorf("security: read random bytes: %w", err)
	}
	return b, nil
}

// RandomToken returns a URL-safe base64-encoded random token with nBytes of entropy.
func RandomToken(nBytes int) (string, error) {
	b, err := RandomBytes(nBytes)
	if err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

// HashToken computes HMAC-SHA256(token, pepper) for storing opaque session/state tokens safely.
func HashToken(token string, pepper []byte) []byte {
	mac := hmac.New(sha256.New, pepper)
	_, _ = mac.Write([]byte(token))
	return mac.Sum(nil)
}

// Equal performs a constant-time comparison of two byte slices.
func Equal(a, b []byte) bool {
	return subtle.ConstantTimeCompare(a, b) == 1
}

// EqualString performs a constant-time comparison of two strings.
func EqualString(a, b string) bool {
	return subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1
}

// ComputeCSRFToken derives a session-bound CSRF token using HMAC-SHA256.
func ComputeCSRFToken(sessionID string, csrfSecret []byte) string {
	mac := hmac.New(sha256.New, csrfSecret)
	_, _ = mac.Write([]byte("tempo-csrf-v1:"))
	_, _ = mac.Write([]byte(sessionID))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

// VerifyCSRFToken verifies a presented CSRF token in constant time.
func VerifyCSRFToken(presented, sessionID string, csrfSecret []byte) bool {
	if presented == "" || sessionID == "" || len(csrfSecret) == 0 {
		return false
	}
	expected := ComputeCSRFToken(sessionID, csrfSecret)
	return EqualString(presented, expected)
}

// PKCEChallenge computes the S256 PKCE code_challenge for a code_verifier.
func PKCEChallenge(verifier string) string {
	sum := sha256.Sum256([]byte(verifier))
	return base64.RawURLEncoding.EncodeToString(sum[:])
}

// EncryptAESGCM encrypts plaintext with AES-256-GCM using a fresh 12-byte random nonce.
// Output format: nonce || ciphertext+tag.
func EncryptAESGCM(plaintext, key32 []byte) ([]byte, error) {
	if len(key32) != 32 {
		return nil, errors.New("security: AES-256 key must be 32 bytes")
	}
	block, err := aes.NewCipher(key32)
	if err != nil {
		return nil, fmt.Errorf("security: aes cipher: %w", err)
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, fmt.Errorf("security: gcm: %w", err)
	}
	nonce, err := RandomBytes(gcm.NonceSize())
	if err != nil {
		return nil, err
	}
	return gcm.Seal(nonce, nonce, plaintext, nil), nil
}

// DecryptAESGCM decrypts data produced by EncryptAESGCM.
func DecryptAESGCM(sealed, key32 []byte) ([]byte, error) {
	if len(key32) != 32 {
		return nil, errors.New("security: AES-256 key must be 32 bytes")
	}
	block, err := aes.NewCipher(key32)
	if err != nil {
		return nil, fmt.Errorf("security: aes cipher: %w", err)
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, fmt.Errorf("security: gcm: %w", err)
	}
	if len(sealed) < gcm.NonceSize() {
		return nil, errors.New("security: ciphertext too short")
	}
	nonce := sealed[:gcm.NonceSize()]
	ciphertext := sealed[gcm.NonceSize():]
	plaintext, err := gcm.Open(nil, nonce, ciphertext, nil)
	if err != nil {
		return nil, fmt.Errorf("security: decrypt failed: %w", err)
	}
	return plaintext, nil
}
