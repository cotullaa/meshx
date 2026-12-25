// Package meshdht provides the Kademlia DHT routing facade for MeshX nodes.
package meshdht

import (
	"context"

	dht "github.com/libp2p/go-libp2p-kad-dht"
	"github.com/cotullaa/meshx/sdk"
)

// DHT aliases the underlying Kademlia distributed hash table instance.
type DHT = dht.IpfsDHT

// Option configures a MeshX DHT instance.
type Option = dht.Option

// Mode re-exports DHT operating mode configuration.
var (
	Mode           = dht.Mode
	ModeAuto       = dht.ModeAuto
	ModeAutoServer = dht.ModeAutoServer
	ModeClient     = dht.ModeClient
	ModeServer     = dht.ModeServer
)

// New initializes a MeshX Kademlia DHT bound to the given Node.
func New(ctx context.Context, node meshx.Node, opts ...Option) (*DHT, error) {
	return dht.New(ctx, node, opts...)
}
