package meshx

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/cotullaa/meshx/sdk/cloud"
)

func TestOpenDefaultFabric(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	cfg := DefaultConfig("acme/telemetry")
	fabric, err := Open(ctx, cfg)
	if err != nil {
		t.Fatalf("expected Fabric to open, got error: %v", err)
	}
	defer fabric.Close()

	if fabric.ID() == "" {
		t.Fatal("expected non-empty Peer ID")
	}
	if fabric.Namespace() != "acme/telemetry" {
		t.Fatalf("unexpected namespace: %s", fabric.Namespace())
	}
	if len(fabric.Addrs()) == 0 {
		t.Fatal("expected at least one listening multiaddr")
	}
	fabric.Meter().RecordPublish(128)
	snap := fabric.Meter().Snapshot()
	if snap.MessagesPublished != 1 || snap.BytesOut != 128 {
		t.Fatalf("unexpected meter snapshot: %+v", snap)
	}
}

func TestCloudClientListPoPs(t *testing.T) {
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{
			"pops": []cloud.PoP{
				{ID: "ap-south-1", City: "Mumbai", Region: "Asia Pacific", LatencyMS: 11.4, Status: "operational"},
			},
		})
	}))
	defer ts.Close()

	c := cloud.NewClient(ts.URL, "mx_test_123")
	pops, err := c.ListPoPs(context.Background())
	if err != nil {
		t.Fatalf("ListPoPs failed: %v", err)
	}
	if len(pops) != 1 || pops[0].ID != "ap-south-1" {
		t.Fatalf("unexpected PoPs response: %+v", pops)
	}
}
