// Package meshx provides the MeshX peer-to-peer networking SDK.
// It exposes an ergonomic, opinionated Go facade with QUIC v1, WebTransport,
// Noise XX, TLS 1.3, Yamux, AutoNAT, Circuit Relay v2, and DCUtR hole punching.
package meshx

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	libp2p "github.com/libp2p/go-libp2p"
	"github.com/libp2p/go-libp2p/core/host"
	"github.com/libp2p/go-libp2p/core/network"
	"github.com/libp2p/go-libp2p/core/peer"
	"github.com/libp2p/go-libp2p/p2p/muxer/yamux"
	"github.com/libp2p/go-libp2p/p2p/security/noise"
	tls "github.com/libp2p/go-libp2p/p2p/security/tls"
	quic "github.com/libp2p/go-libp2p/p2p/transport/quic"
	webtransport "github.com/libp2p/go-libp2p/p2p/transport/webtransport"
)

// Version identifies the MeshX SDK release.
const Version = "2.4.0"

// Node is a running MeshX peer host.
type Node = host.Host

// Option configures a MeshX Node.
type Option = libp2p.Option

// PeerID uniquely identifies a node via its cryptographic public key.
type PeerID = peer.ID

// Re-exported option constructors under the MeshX namespace.
var (
	ListenAddrStrings  = libp2p.ListenAddrStrings
	Transport          = libp2p.Transport
	Security           = libp2p.Security
	Muxer              = libp2p.Muxer
	ResourceManager    = libp2p.ResourceManager
	EnableNATService   = libp2p.EnableNATService
	EnableRelay        = libp2p.EnableRelay
	EnableHolePunching = libp2p.EnableHolePunching
	NATPortMap         = libp2p.NATPortMap
)

// Re-exported transport, muxer, and security primitives.
var (
	QUICTransport         = quic.NewTransport
	WebTransportTransport = webtransport.New
	NoiseID               = noise.ID
	NewNoise              = noise.New
	TLSID                 = tls.ID
	NewTLS                = tls.New
	YamuxTransport        = yamux.DefaultTransport
)

// DefaultOptions returns MeshX's production-ready defaults:
// QUIC v1, WebTransport, Noise XX, TLS 1.3, Yamux, AutoNAT, Relay, and DCUtR.
func DefaultOptions() []Option {
	return []Option{
		Transport(quic.NewTransport),
		Transport(webtransport.New),
		Security(noise.ID, noise.New),
		Security(tls.ID, tls.New),
		Muxer("/meshx/mux/1.0.0", yamux.DefaultTransport),
		ListenAddrStrings(
			"/ip4/0.0.0.0/udp/0/quic-v1",
			"/ip4/0.0.0.0/udp/0/quic-v1/webtransport",
		),
		EnableNATService(),
		EnableRelay(),
		EnableHolePunching(),
		NATPortMap(),
	}
}

// New initializes and starts a new MeshX Node.
// When no options are passed, DefaultOptions are applied automatically.
func New(opts ...Option) (Node, error) {
	if len(opts) == 0 {
		opts = DefaultOptions()
	}
	return libp2p.New(opts...)
}

// NewResourceManager returns a convenience alias placeholder hook for users
// injecting a custom network.ResourceManager implementation.
func WithResourceManager(rm network.ResourceManager) Option {
	return libp2p.ResourceManager(rm)
}

// CloudClient connects a MeshX SDK application to the MeshX Cloud control plane API.
type CloudClient struct {
	BaseURL    string
	APIKey     string
	HTTPClient *http.Client
}

// PoP represents a MeshX Cloud Relay edge point of presence.
type PoP struct {
	ID         string  `json:"id"`
	City       string  `json:"city"`
	Region     string  `json:"region"`
	Multiaddr  string  `json:"multiaddr"`
	LatencyMS  float64 `json:"latencyMs"`
	Status     string  `json:"status"`
}

// NewCloudClient creates a REST client for MeshX Cloud Relay APIs.
func NewCloudClient(baseURL, apiKey string) *CloudClient {
	return &CloudClient{
		BaseURL: strings.TrimRight(baseURL, "/"),
		APIKey:  apiKey,
		HTTPClient: &http.Client{
			Timeout: 10 * time.Second,
		},
	}
}

// ListPoPs fetches live global relay points of presence from the MeshX API.
func (c *CloudClient) ListPoPs(ctx context.Context) ([]PoP, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.BaseURL+"/api/pops", nil)
	if err != nil {
		return nil, err
	}
	if c.APIKey != "" {
		req.Header.Set("Authorization", "Bearer "+c.APIKey)
	}
	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("meshx cloud returned HTTP %d", resp.StatusCode)
	}
	var payload struct {
		PoPs []PoP `json:"pops"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return nil, err
	}
	return payload.PoPs, nil
}

// Publish broadcasts a message to a MeshX Cloud PubSub topic.
func (c *CloudClient) Publish(ctx context.Context, topic string, data any) error {
	body, err := json.Marshal(map[string]any{
		"topic":   topic,
		"payload": data,
	})
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.BaseURL+"/api/pubsub/publish", bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	if c.APIKey != "" {
		req.Header.Set("Authorization", "Bearer "+c.APIKey)
	}
	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("meshx publish returned HTTP %d", resp.StatusCode)
	}
	return nil
}
