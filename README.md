# MeshX

**Zero-trust routing. Infinite topology.**

[![MeshX SDK CI](https://github.com/cotullaa/meshx/actions/workflows/ci.yml/badge.svg)](https://github.com/cotullaa/meshx/actions/workflows/ci.yml)
[![Go Reference](https://img.shields.io/badge/Go-1.22+-00ADD8?logo=go&logoColor=white)](./sdk)
[![Live Site](https://img.shields.io/badge/Netlify-Live-00C7B7?logo=netlify&logoColor=white)](https://meshxapi.netlify.app)

A modular peer-to-peer networking platform engineered in Go — featuring the **MeshX Go SDK**, a sleek **Cloud Console**, **18 global PoP relay APIs**, live **GossipSub PubSub**, and a deployable **edge relay daemon**.

## Live Links

- **Website:** https://meshxapi.netlify.app
- **Cloud Console:** https://meshxapi.netlify.app/console
- **API Health:** https://meshxapi.netlify.app/api/health
- **GitHub Actions CI:** https://github.com/cotullaa/meshx/actions

## Install the Go SDK

```bash
go get github.com/cotullaa/meshx/sdk@v2.5.0
```

```go
package main

import (
    "context"
    "fmt"
    "github.com/cotullaa/meshx/sdk"
)

func main() {
    cfg := meshx.DefaultConfig("acme/sensors")
    fabric, err := meshx.Open(context.Background(), cfg)
    if err != nil {
        panic(err)
    }
    defer fabric.Close()

    fmt.Println("Fabric Node:", fabric.ID())
    fmt.Println("Namespace: ", fabric.Namespace())
}
```

## Architecture

| Layer | Protocol Stack |
| :--- | :--- |
| **L1 Transports** | QUIC v1 (0-RTT), WebTransport, WebSockets, TCP |
| **L2 Security** | Noise XX, TLS 1.3, Ed25519 self-certifying Peer IDs |
| **L3 Multiplexing** | Yamux, native QUIC bidirectional streams |
| **L4 Routing** | Kademlia DHT, AutoNAT, local mDNS discovery |
| **L5 Messaging** | GossipSub v1.1 topic meshes, DCUtR hole punching |

## Repository Structure

```text
.
├── index.html, style.css, app.js          # Sleek landing page & interactive 3D orbital mesh
├── console.html, console.css, console.js  # MeshX Cloud Console (Nodes, API Keys, PubSub, Billing)
├── server.js                              # Zero-dependency Node.js REST & SSE server
├── netlify.toml                           # Netlify build, redirects & security headers
├── netlify/functions/api.mjs              # Serverless API handler for Netlify Functions
├── Dockerfile & render.yaml               # Persistent container deployment configs
└── sdk/
    ├── go.mod                             # github.com/cotullaa/meshx/sdk (v2.5.0)
    ├── config.go                          # Typed Config struct & production defaults
    ├── fabric.go                          # meshx.Open(ctx, cfg) -> *Fabric runtime
    ├── identity/token.go                  # HMAC-SHA256 signed tenant ACL capability tokens
    ├── overlay/policy.go                  # Geo-fenced & latency-aware PoP routing policy
    ├── channels/channel.go                # Namespaced PubSub + offline store-and-forward mailbox
    ├── telemetry/meter.go                 # Atomic bandwidth & message usage meter
    ├── cloud/client.go                    # Control plane REST client (PoPs, Publish, Usage)
    ├── cmd/meshx-relay/main.go            # Deployable edge relay & DHT server daemon
    └── examples/
        ├── quickstart/main.go             # Fabric + ACL token + policy PoP selection
        └── pubsub-chat/main.go            # Namespaced channel chat example
```

## REST & SSE API Reference

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/api/health` | `GET` | Service status, version, runtime & uptime |
| `/api/metrics` | `GET` | Live PoPs, active nodes, streams & average RTT |
| `/api/pops` | `GET` | 18 global MeshX Cloud Relay PoPs with multiaddrs |
| `/api/auth/register`, `login`, `logout`, `me` | `POST`/`GET` | Salted `scrypt` auth + HMAC-SHA256 sessions |
| `/api/keys`, `/api/keys/:id` | `GET`/`POST`/`DELETE` | SHA-256 hashed `mx_live_` API key management |
| `/api/nodes`, `/api/nodes/:id` | `GET`/`POST`/`DELETE` | Edge node provisioning & lifecycle |
| `/api/trace` | `POST` | Live multi-stage handshake trace by PoP region |
| `/api/pubsub/stream` | `GET` | Server-Sent Events live PubSub bus |
| `/api/pubsub/publish` | `POST` | Broadcast message to a topic |
| `/api/billing/plans`, `checkout` | `GET`/`POST` | Workspace plans & sandbox billing |
| `/api/contact` | `POST` | Enterprise inquiry intake |
| `/api/acl/tokens`, `/api/acl/tokens/:id` | `GET`/`POST`/`DELETE` | Zero-trust HMAC-SHA256 namespace capability tokens |
| `/api/webhooks`, `/api/webhooks/:id` | `GET`/`POST`/`DELETE` | HTTPS event bridge webhooks with signing secrets |
| `/api/usage` | `GET` | Bandwidth/message metering & quota consumption |
| `/api/sdk/manifest`, `download/:file` | `GET` | SDK metadata & file downloads |

## Run Locally

```bash
node server.js
# Website: http://localhost:9090
# Console: http://localhost:9090/console
```

## License & Notices

Licensed under the MIT License. See [`sdk/LICENSE`](./sdk/LICENSE) and [`sdk/NOTICE`](./sdk/NOTICE) for required third-party open-source attributions.
