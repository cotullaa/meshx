package meshx

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestNewDefaultNode(t *testing.T) {
	node, err := New()
	if err != nil {
		t.Fatalf("expected node to start, got error: %v", err)
	}
	defer node.Close()

	if node.ID() == "" {
		t.Fatal("expected non-empty Node ID")
	}
	if len(node.Addrs()) == 0 {
		t.Fatal("expected at least one listening multiaddr")
	}
}

func TestCloudClientListPoPs(t *testing.T) {
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/pops" {
			t.Fatalf("unexpected path: %s", r.URL.Path)
		}
		_ = json.NewEncoder(w).Encode(map[string]any{
			"pops": []PoP{
				{ID: "ap-south-1", City: "Mumbai", Region: "Asia Pacific", LatencyMS: 11.4, Status: "operational"},
			},
		})
	}))
	defer ts.Close()

	client := NewCloudClient(ts.URL, "mx_test_123")
	pops, err := client.ListPoPs(context.Background())
	if err != nil {
		t.Fatalf("ListPoPs failed: %v", err)
	}
	if len(pops) != 1 || pops[0].ID != "ap-south-1" {
		t.Fatalf("unexpected PoPs response: %+v", pops)
	}
}
