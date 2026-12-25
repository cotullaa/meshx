// Package identity manages cryptographic capability tokens and tenant ACL enforcement.
package identity

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"strings"
	"time"
)

// Claims represent the signed permissions inside a MeshX capability token.
type Claims struct {
	Namespace string   `json:"ns"`
	PeerID    string   `json:"pid"` // "*" allows any peer holding the token
	Scopes    []string `json:"scopes"`
	IssuedAt  int64    `json:"iat"`
	ExpiresAt int64    `json:"exp"`
}

// IssueToken signs a new base64url capability token using the tenant secret.
func IssueToken(secret []byte, claims Claims, ttl time.Duration) (string, error) {
	if len(secret) == 0 {
		return "", errors.New("identity: empty signing secret")
	}
	if claims.Namespace == "" {
		return "", errors.New("identity: namespace is required")
	}
	if claims.PeerID == "" {
		claims.PeerID = "*"
	}
	if len(claims.Scopes) == 0 {
		claims.Scopes = []string{"join", "publish", "subscribe"}
	}
	now := time.Now().UTC().Unix()
	claims.IssuedAt = now
	if ttl <= 0 {
		ttl = 24 * time.Hour
	}
	claims.ExpiresAt = now + int64(ttl.Seconds())

	raw, err := json.Marshal(claims)
	if err != nil {
		return "", err
	}
	payload := base64.RawURLEncoding.EncodeToString(raw)
	mac := hmac.New(sha256.New, secret)
	mac.Write([]byte(payload))
	sig := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	return "mxcap_" + payload + "." + sig, nil
}

// VerifyToken validates signature and expiry, returning decoded Claims.
func VerifyToken(secret []byte, token string) (*Claims, error) {
	trimmed := strings.TrimPrefix(token, "mxcap_")
	parts := strings.Split(trimmed, ".")
	if len(parts) != 2 {
		return nil, errors.New("identity: malformed token")
	}
	mac := hmac.New(sha256.New, secret)
	mac.Write([]byte(parts[0]))
	expected := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	if !hmac.Equal([]byte(parts[1]), []byte(expected)) {
		return nil, errors.New("identity: invalid token signature")
	}
	raw, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return nil, err
	}
	var c Claims
	if err := json.Unmarshal(raw, &c); err != nil {
		return nil, err
	}
	if time.Now().UTC().Unix() > c.ExpiresAt {
		return nil, errors.New("identity: token expired")
	}
	return &c, nil
}

// AuthorizeNamespace confirms a token grants access for a specific peer and namespace.
func AuthorizeNamespace(secret []byte, token, namespace, peerID string) bool {
	c, err := VerifyToken(secret, token)
	if err != nil {
		return false
	}
	if c.Namespace != namespace {
		if !strings.HasSuffix(c.Namespace, "*") || !strings.HasPrefix(namespace, strings.TrimSuffix(c.Namespace, "*")) {
			return false
		}
	}
	return c.PeerID == "*" || c.PeerID == peerID
}
