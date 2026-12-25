// Package meshx provides the MeshX Fabric peer-to-peer networking runtime.
// It delivers zero-trust tenant isolation, QUIC v1/WebTransport connectivity,
// adaptive NAT traversal, usage metering, and control plane integration.
package meshx

import (
	"context"
	"fmt"

	libp2p "github.com/libp2p/go-libp2p"
	"github.com/libp2p/go-libp2p/core/host"
	"github.com/libp2p/go-libp2p/core/peer"
	"github.com/libp2p/go-libp2p/p2p/muxer/yamux"
	"github.com/libp2p/go-libp2p/p2p/security/noise"
	tls "github.com/libp2p/go-libp2p/p2p/security/tls"
	quic "github.com/libp2p/go-libp2p/p2p/transport/quic"
	webtransport "github.com/libp2p/go-libp2p/p2p/transport/webtransport"

	"github.com/cotullaa/meshx/sdk/telemetry"
)

// Fabric is a running MeshX node runtime with integrated telemetry and tenant config.
type Fabric struct {
	ctx    context.Context
	cancel context.CancelFunc
	cfg    Config
	host   host.Host
	meter  *telemetry.Meter
}

// Open initializes and starts a new MeshX Fabric using the supplied Config.
func Open(ctx context.Context, cfg Config) (*Fabric, error) {
	if ctx == nil {
		ctx = context.Background()
	}
	if cfg.Namespace == "" {
		cfg = DefaultConfig("default")
	}

	fctx, cancel := context.WithCancel(ctx)
	addrs := []string{fmt.Sprintf("/ip4/0.0.0.0/udp/%d/quic-v1", cfg.ListenPort)}
	if cfg.EnableWebTransport {
		addrs = append(addrs, fmt.Sprintf("/ip4/0.0.0.0/udp/%d/quic-v1/webtransport", cfg.ListenPort))
	}

	opts := []libp2p.Option{
		libp2p.Transport(quic.NewTransport),
		libp2p.Security(noise.ID, noise.New),
		libp2p.Security(tls.ID, tls.New),
		libp2p.Muxer("/meshx/mux/2.5.0", yamux.DefaultTransport),
		libp2p.ListenAddrStrings(addrs...),
	}
	if cfg.EnableWebTransport {
		opts = append(opts, libp2p.Transport(webtransport.New))
	}
	if cfg.EnableNATTraversal {
		opts = append(opts,
			libp2p.EnableNATService(),
			libp2p.EnableRelay(),
			libp2p.EnableHolePunching(),
			libp2p.NATPortMap(),
		)
	}

	h, err := libp2p.New(opts...)
	if err != nil {
		cancel()
		return nil, fmt.Errorf("meshx open failed: %w", err)
	}

	return &Fabric{
		ctx:    fctx,
		cancel: cancel,
		cfg:    cfg,
		host:   h,
		meter:  telemetry.NewMeter(cfg.Namespace),
	}, nil
}

// ID returns the cryptographic Peer ID bound to this Fabric's public key.
func (f *Fabric) ID() peer.ID { return f.host.ID() }

// Addrs returns the active listening multiaddresses for this Fabric.
func (f *Fabric) Addrs() []string {
	raw := f.host.Addrs()
	out := make([]string, len(raw))
	for i, a := range raw {
		out[i] = a.String()
	}
	return out
}

// Namespace returns the tenant namespace configured for this Fabric.
func (f *Fabric) Namespace() string { return f.cfg.Namespace }

// Config returns the active runtime configuration.
func (f *Fabric) Config() Config { return f.cfg }

// Meter returns the thread-safe bandwidth & message usage meter.
func (f *Fabric) Meter() *telemetry.Meter { return f.meter }

// Host exposes the underlying host interface for advanced integrations.
func (f *Fabric) Host() host.Host { return f.host }

// Close gracefully shuts down the Fabric runtime.
func (f *Fabric) Close() error {
	f.cancel()
	return f.host.Close()
}
