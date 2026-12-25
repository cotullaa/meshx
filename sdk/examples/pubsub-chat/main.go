package main

import (
	"bufio"
	"context"
	"fmt"
	"log"
	"os"
	"strings"

	"github.com/cotullaa/meshx/sdk"
	"github.com/cotullaa/meshx/sdk/channels"
)

func main() {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	fabric, err := meshx.Open(ctx, meshx.DefaultConfig("meshx/public"))
	if err != nil {
		log.Fatalf("meshx open failed: %v", err)
	}
	defer fabric.Close()

	ch, err := channels.OpenChannel(ctx, fabric, "chat")
	if err != nil {
		log.Fatalf("open channel failed: %v", err)
	}

	fmt.Printf("MeshX Channel Chat online\nNode:    %s\nChannel: %s\n", fabric.ID(), ch.Name())

	go func() {
		for {
			env, err := ch.Next(ctx)
			if err != nil {
				return
			}
			fmt.Printf("[%s] %s\n", env.From[:12], string(env.Payload))
		}
	}()

	scanner := bufio.NewScanner(os.Stdin)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" {
			continue
		}
		if err := ch.Publish(ctx, []byte(line)); err != nil {
			log.Printf("publish error: %v", err)
		}
	}
}
