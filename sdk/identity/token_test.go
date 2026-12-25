// Package identity tests capability token issuance and ACL authorization.
package identity

import (
	"testing"
	"time"
)

func TestCapabilityTokenLifecycle(t *testing.T) {
	secret := []byte("meshx-test-signing-key-32-bytes!")
	tok, err := IssueToken(secret, Claims{
		Namespace: "acme/*",
		PeerID:    "12D3KooWTestPeer",
		Scopes:    []string{"join", "publish"},
	}, 2*time.Minute)
	if err != nil {
		t.Fatalf("IssueToken failed: %v", err)
	}

	if !AuthorizeNamespace(secret, tok, "acme/telemetry", "12D3KooWTestPeer") {
		t.Fatal("expected wildcard namespace authorization to succeed")
	}
	if AuthorizeNamespace(secret, tok, "other/telemetry", "12D3KooWTestPeer") {
		t.Fatal("expected cross-tenant namespace to be denied")
	}
	if AuthorizeNamespace(secret, tok, "acme/telemetry", "12D3KooWOtherPeer") {
		t.Fatal("expected mismatched Peer ID to be denied")
	}
	if _, err := VerifyToken([]byte("wrong-secret"), tok); err == nil {
		t.Fatal("expected invalid signature error")
	}
}
