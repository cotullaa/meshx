package main

import (
	"bufio"
	"context"
	"fmt"
	"log"
	"os"
	"strings"

	"github.com/cotullaa/meshx/sdk"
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

	ps, err := meshsub.NewGossipSub(ctx, node)
	if err != nil {
		log.Fatalf("meshsub init failed: %v", err)
	}

	topicName := "meshx/public/chat"
	topic, err := ps.Join(topicName)
	if err != nil {
		log.Fatalf("join topic failed: %v", err)
	}
	sub, err := topic.Subscribe()
	if err != nil {
		log.Fatalf("subscribe failed: %v", err)
	}

	fmt.Printf("MeshX PubSub Chat online\nNode ID: %s\nTopic:   %s\nType a message and press Enter:\n", node.ID(), topicName)

	go func() {
		for {
			msg, err := sub.Next(ctx)
			if err != nil {
				return
			}
			if msg.ReceivedFrom == node.ID() {
				continue
			}
			fmt.Printf("[%s] %s\n", msg.ReceivedFrom.ShortString(), string(msg.Data))
		}
	}()

	scanner := bufio.NewScanner(os.Stdin)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" {
			continue
		}
		if err := topic.Publish(ctx, []byte(line)); err != nil {
			log.Printf("publish error: %v", err)
		}
	}
}
