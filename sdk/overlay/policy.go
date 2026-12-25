// Package overlay provides geo-fenced routing policies and Kademlia discovery.
package overlay

import (
	"context"
	"errors"

	dht "github.com/libp2p/go-libp2p-kad-dht"
	"github.com/cotullaa/meshx/sdk"
	"github.com/cotullaa/meshx/sdk/cloud"
)

// Policy controls which regional PoPs a node is allowed to route through.
type Policy struct {
	AllowedRegions []string
	MaxLatencyMS   float64
}

// Router wraps the distributed Kademlia table and applies regional policy filters.
type Router struct {
	dht    *dht.IpfsDHT
	policy Policy
}

// NewRouter initializes a MeshX overlay router bound to a Fabric runtime.
func NewRouter(ctx context.Context, fabric *meshx.Fabric, policy Policy) (*Router, error) {
	mode := dht.ModeAuto
	if fabric.Config().EnableDHTServer {
		mode = dht.ModeServer
	}
	table, err := dht.New(ctx, fabric.Host(), dht.Mode(mode))
	if err != nil {
		return nil, err
	}
	return &Router{dht: table, policy: policy}, nil
}

// Bootstrap joins the distributed overlay table.
func (r *Router) Bootstrap(ctx context.Context) error {
	return r.dht.Bootstrap(ctx)
}

// SelectBestPoP returns the lowest-latency PoP matching the routing Policy.
func (r *Router) SelectBestPoP(pops []cloud.PoP) (*cloud.PoP, error) {
	allowed := make(map[string]bool, len(r.policy.AllowedRegions))
	for _, reg := range r.policy.AllowedRegions {
		allowed[reg] = true
	}
	var best *cloud.PoP
	for i := range pops {
		p := &pops[i]
		if len(allowed) > 0 && !allowed[p.ID] {
			continue
		}
		if r.policy.MaxLatencyMS > 0 && p.LatencyMS > r.policy.MaxLatencyMS {
			continue
		}
		if best == nil || p.LatencyMS < best.LatencyMS {
			best = p
		}
	}
	if best == nil {
		return nil, errors.New("overlay: no PoP matches routing policy")
	}
	return best, nil
}
