package main

import (
	"context"
	"fmt"
	"log"
	"os"
	"os/signal"
	"strconv"
	"syscall"

	"github.com/cotullaa/meshx/sdk"
	"github.com/cotullaa/meshx/sdk/overlay"
)

func main() {
	port := 4001
	if p := os.Getenv("MESHX_PORT"); p != "" {
		if parsed, err := strconv.Atoi(p); err == nil {
			port = parsed
		}
	}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	cfg := meshx.DefaultConfig("meshx/relay")
	cfg.ListenPort = port
	cfg.EnableDHTServer = true

	fabric, err := meshx.Open(ctx, cfg)
	if err != nil {
		log.Fatalf("relay start failed: %v", err)
	}
	defer fabric.Close()

	router, err := overlay.NewRouter(ctx, fabric, overlay.Policy{
		AllowedRegions: cfg.Regions,
	})
	if err != nil {
		log.Fatalf("overlay router failed: %v", err)
	}
	_ = router.Bootstrap(ctx)

	fmt.Println("MeshX Fabric Edge Relay online (v" + meshx.Version + ")")
	fmt.Println("Node ID:", fabric.ID())
	for _, addr := range fabric.Addrs() {
		fmt.Printf("  %s/p2p/%s\n", addr, fabric.ID())
	}

	sig := make(chan os.Signal, 1)
	signal.Notify(sig, syscall.SIGINT, syscall.SIGTERM)
	<-sig
	fmt.Println("\nShutting down MeshX relay cleanly...")
}
