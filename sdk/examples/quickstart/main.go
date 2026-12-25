package main

import (
	"context"
	"fmt"
	"log"

	"github.com/cotullaa/meshx/sdk"
	"github.com/cotullaa/meshx/sdk/meshdht"
	"github.com/cotullaa/meshx/sdk/meshsub"
)

func main() {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	node, err := meshx.New()
	if err != nil {
		log.Fatalf("meshx init failed: %v", err)
	}
	defer node.Close()

	fmt.Println("MeshX Node ID:", node.ID())
	fmt.Println("Listening Addrs:", node.Addrs())

	// Bootstrap Kademlia DHT
	dhtNode, err := meshdht.New(ctx, node, meshdht.Mode(meshdht.ModeAutoServer))
	if err != nil {
		log.Fatalf("meshdht init failed: %v", err)
	}
	_ = dhtNode.Bootstrap(ctx)

	// Join GossipSub topic
	ps, err := meshsub.NewGossipSub(ctx, node)
	if err != nil {
		log.Fatalf("meshsub init failed: %v", err)
	}
	topic, err := ps.Join("meshx/events/v1")
	if err != nil {
		log.Fatalf("topic join failed: %v", err)
	}
	if err := topic.Publish(ctx, []byte("hello from MeshX")); err != nil {
		log.Printf("publish warning (no peers connected yet): %v", err)
	}

	// Optional: query local or hosted MeshX Cloud Relay API
	cloud := meshx.NewCloudClient("http://localhost:9090", "")
	pops, err := cloud.ListPoPs(ctx)
	if err == nil {
		fmt.Printf("Connected to MeshX Cloud (%d global PoPs online)\n", len(pops))
	}
}
