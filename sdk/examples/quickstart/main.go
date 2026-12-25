package main

import (
	"context"
	"fmt"
	"log"
	"time"

	"github.com/cotullaa/meshx/sdk"
	"github.com/cotullaa/meshx/sdk/cloud"
	"github.com/cotullaa/meshx/sdk/identity"
	"github.com/cotullaa/meshx/sdk/overlay"
)

func main() {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	cfg := meshx.DefaultConfig("acme/sensors")
	cfg.Regions = []string{"ap-south-1", "ap-south-2", "eu-central-1"}

	fabric, err := meshx.Open(ctx, cfg)
	if err != nil {
		log.Fatalf("meshx open failed: %v", err)
	}
	defer fabric.Close()

	fmt.Println("MeshX Fabric Node:", fabric.ID())
	fmt.Println("Namespace:", fabric.Namespace())

	// Issue a signed zero-trust capability token for this node
	tok, err := identity.IssueToken([]byte("replace-with-tenant-secret"), identity.Claims{
		Namespace: "acme/*",
		PeerID:    fabric.ID().String(),
	}, time.Hour)
	if err == nil {
		fmt.Println("Capability Token:", tok[:28]+"…")
	}

	// Pick lowest-latency PoP allowed by geo-fence policy
	client := cloud.NewClient("https://meshxapi.netlify.app", "")
	pops, err := client.ListPoPs(ctx)
	if err == nil {
		router, err := overlay.NewRouter(ctx, fabric, overlay.Policy{AllowedRegions: cfg.Regions})
		if err == nil {
			if best, err := router.SelectBestPoP(pops); err == nil {
				fmt.Printf("Selected PoP: %s (%s) — %.1fms\n", best.City, best.ID, best.LatencyMS)
			}
		}
	}
}
