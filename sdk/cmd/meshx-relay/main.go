package main

import (
	"context"
	"fmt"
	"log"
	"os"
	"os/signal"
	"syscall"

	"github.com/cotullaa/meshx/sdk"
	"github.com/cotullaa/meshx/sdk/meshdht"
)

func main() {
	port := os.Getenv("MESHX_PORT")
	if port == "" {
		port = "4001"
	}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	node, err := meshx.New(
		meshx.Transport(meshx.QUICTransport),
		meshx.Transport(meshx.WebTransportTransport),
		meshx.Security(meshx.NoiseID, meshx.NewNoise),
		meshx.Security(meshx.TLSID, meshx.NewTLS),
		meshx.Muxer("/meshx/mux/1.0.0", meshx.YamuxTransport),
		meshx.ListenAddrStrings(
			fmt.Sprintf("/ip4/0.0.0.0/udp/%s/quic-v1", port),
			fmt.Sprintf("/ip4/0.0.0.0/udp/%s/quic-v1/webtransport", port),
		),
		meshx.EnableNATService(),
		meshx.EnableRelay(),
		meshx.EnableHolePunching(),
	)
	if err != nil {
		log.Fatalf("relay start failed: %v", err)
	}
	defer node.Close()

	dhtNode, err := meshdht.New(ctx, node, meshdht.Mode(meshdht.ModeServer))
	if err != nil {
		log.Fatalf("dht server failed: %v", err)
	}
	_ = dhtNode.Bootstrap(ctx)

	fmt.Println("MeshX Edge Relay & DHT Server online")
	fmt.Println("Node ID:", node.ID())
	for _, addr := range node.Addrs() {
		fmt.Printf("  %s/p2p/%s\n", addr, node.ID())
	}

	sig := make(chan os.Signal, 1)
	signal.Notify(sig, syscall.SIGINT, syscall.SIGTERM)
	<-sig
	fmt.Println("\nShutting down MeshX relay cleanly...")
}
