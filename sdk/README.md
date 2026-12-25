# MeshX Fabric SDK (`v2.5.0`)

Zero-trust transport. Deterministic routing.

`github.com/cotullaa/meshx/sdk` organizes peer-to-peer networking around MeshX's own commercial domain primitives—**`Fabric`**, **`Config`**, **signed tenant ACL capability tokens**, **geo-fenced routing policies**, **store-and-forward channels**, and **bandwidth metering**.

## Install

```bash
go get github.com/cotullaa/meshx/sdk@v2.5.0
```

## Quickstart

```go
cfg := meshx.DefaultConfig("acme/sensors")
fabric, err := meshx.Open(ctx, cfg)
if err != nil {
    panic(err)
}
defer fabric.Close()
```

## Package Architecture

- `github.com/cotullaa/meshx/sdk` — `Config`, `Fabric`, and `meshx.Open(ctx, cfg)`
- `github.com/cotullaa/meshx/sdk/identity` — HMAC-SHA256 signed capability tokens & namespace ACLs
- `github.com/cotullaa/meshx/sdk/overlay` — Geo-fenced & latency-aware PoP routing policy
- `github.com/cotullaa/meshx/sdk/channels` — Namespaced GossipSub channels with bounded offline mailbox
- `github.com/cotullaa/meshx/sdk/telemetry` — Thread-safe atomic bandwidth & message meter
- `github.com/cotullaa/meshx/sdk/cloud` — Control plane REST client (`ListPoPs`, `Publish`, `GetUsage`)
- `cmd/meshx-relay` — Deployable edge relay & DHT server daemon

## License & Notices

MIT License. See [LICENSE](./LICENSE) and [NOTICE](./NOTICE) for required third-party attributions.
