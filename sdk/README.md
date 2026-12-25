# MeshX Go SDK

Zero-trust routing. Infinite topology.

`github.com/cotullaa/meshx/sdk` is a modular peer-to-peer networking SDK for Go with production-ready defaults for QUIC v1, WebTransport, Noise XX, TLS 1.3, Yamux multiplexing, Kademlia DHT, GossipSub v1.1, AutoNAT, Circuit Relay v2, and DCUtR hole punching—plus a built-in REST client for **MeshX Cloud Relay**.

## Install

```bash
go get github.com/cotullaa/meshx/sdk@latest
```

## Quickstart

```go
package main

import (
    "fmt"
    "github.com/cotullaa/meshx/sdk"
)

func main() {
    node, err := meshx.New()
    if err != nil {
        panic(err)
    }
    defer node.Close()

    fmt.Println("Node ID:", node.ID())
    fmt.Println("Addrs:", node.Addrs())
}
```

## Packages

- `github.com/cotullaa/meshx/sdk` — Core host facade, production defaults, and `CloudClient`
- `github.com/cotullaa/meshx/sdk/meshdht` — Kademlia DHT routing
- `github.com/cotullaa/meshx/sdk/meshsub` — GossipSub v1.1 publish/subscribe

## Cloud Control Plane API

Connect your Go nodes to a MeshX Cloud Relay server:

```go
cloud := meshx.NewCloudClient("https://api.meshx.example", "mx_live_your_key")
pops, _ := cloud.ListPoPs(ctx)
_ = cloud.Publish(ctx, "meshx/events/v1", map[string]any{"status": "online"})
```

## License & Notices

Licensed under the MIT License. See [LICENSE](./LICENSE) and [NOTICE](./NOTICE) for required third-party open-source attributions.
