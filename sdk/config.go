package meshx

// Version identifies the MeshX Fabric SDK release.
const Version = "2.5.0"

// Config defines a MeshX Fabric runtime configuration.
type Config struct {
	// Namespace isolates this node inside a logical tenant mesh (e.g. "acme/sensors").
	Namespace string

	// Regions pins preferred relay PoP regions for geo-fenced routing.
	Regions []string

	// ListenPort sets the primary UDP port for QUIC v1 & WebTransport (0 = ephemeral).
	ListenPort int

	// EnableWebTransport exposes HTTP/3 browser-compatible listeners.
	EnableWebTransport bool

	// EnableNATTraversal turns on AutoNAT probing, Relay v2, and DCUtR hole punching.
	EnableNATTraversal bool

	// EnableDHTServer promotes this node to a Kademlia routing server.
	EnableDHTServer bool

	// MailboxCapacity sets the per-channel offline store-and-forward buffer size.
	MailboxCapacity int
}

// DefaultConfig returns MeshX's recommended zero-trust production configuration.
func DefaultConfig(namespace string) Config {
	if namespace == "" {
		namespace = "default"
	}
	return Config{
		Namespace:          namespace,
		Regions:            []string{"ap-south-1", "eu-central-1", "us-east-1"},
		ListenPort:         0,
		EnableWebTransport: true,
		EnableNATTraversal: true,
		EnableDHTServer:    false,
		MailboxCapacity:    256,
	}
}
