// Package meshsub provides the GossipSub v1.1 publish/subscribe facade for MeshX.
package meshsub

import (
	"context"

	pubsub "github.com/libp2p/go-libp2p-pubsub"
	"github.com/cotullaa/meshx/sdk"
)

// PubSub aliases the MeshX GossipSub router.
type PubSub = pubsub.PubSub

// Topic represents a joined MeshX broadcast topic.
type Topic = pubsub.Topic

// Subscription streams incoming messages for a topic.
type Subscription = pubsub.Subscription

// Option configures a MeshX PubSub router.
type Option = pubsub.Option

// NewGossipSub creates a hardened GossipSub v1.1 mesh router on the given Node.
func NewGossipSub(ctx context.Context, node meshx.Node, opts ...Option) (*PubSub, error) {
	return pubsub.NewGossipSub(ctx, node, opts...)
}
