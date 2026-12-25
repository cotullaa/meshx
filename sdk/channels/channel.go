// Package channels implements namespace-scoped PubSub channels with
// integrated usage metering and a bounded store-and-forward offline mailbox.
package channels

import (
	"context"
	"sync"
	"time"

	pubsub "github.com/libp2p/go-libp2p-pubsub"
	"github.com/cotullaa/meshx/sdk"
)

// Envelope represents a timestamped message delivered over a Channel.
type Envelope struct {
	Channel   string    `json:"channel"`
	From      string    `json:"from"`
	Payload   []byte    `json:"payload"`
	Timestamp time.Time `json:"timestamp"`
}

// Mailbox buffers recent channel messages for temporarily offline peers.
type Mailbox struct {
	mu       sync.Mutex
	capacity int
	items    []Envelope
}

// NewMailbox creates a bounded ring-style offline buffer.
func NewMailbox(capacity int) *Mailbox {
	if capacity <= 0 {
		capacity = 128
	}
	return &Mailbox{capacity: capacity}
}

// Push stores an envelope, dropping the oldest when capacity is reached.
func (m *Mailbox) Push(env Envelope) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if len(m.items) >= m.capacity {
		m.items = m.items[1:]
	}
	m.items = append(m.items, env)
}

// Drain returns and clears buffered envelopes.
func (m *Mailbox) Drain() []Envelope {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := make([]Envelope, len(m.items))
	copy(out, m.items)
	m.items = nil
	return out
}

// Channel represents a tenant-scoped broadcast channel on a MeshX Fabric.
type Channel struct {
	fabric  *meshx.Fabric
	name    string
	topic   *pubsub.Topic
	sub     *pubsub.Subscription
	mailbox *Mailbox
}

// OpenChannel joins `<namespace>/<name>` on GossipSub v1.1 and attaches metering.
func OpenChannel(ctx context.Context, fabric *meshx.Fabric, name string) (*Channel, error) {
	ps, err := pubsub.NewGossipSub(ctx, fabric.Host())
	if err != nil {
		return nil, err
	}
	fullName := fabric.Namespace() + "/" + name
	topic, err := ps.Join(fullName)
	if err != nil {
		return nil, err
	}
	sub, err := topic.Subscribe()
	if err != nil {
		return nil, err
	}
	return &Channel{
		fabric:  fabric,
		name:    fullName,
		topic:   topic,
		sub:     sub,
		mailbox: NewMailbox(fabric.Config().MailboxCapacity),
	}, nil
}

// Name returns the fully qualified namespace/channel identifier.
func (c *Channel) Name() string { return c.name }

// Mailbox exposes the local store-and-forward buffer for offline peer sync.
func (c *Channel) Mailbox() *Mailbox { return c.mailbox }

// Publish broadcasts payload bytes and records outbound usage telemetry.
func (c *Channel) Publish(ctx context.Context, payload []byte) error {
	c.fabric.Meter().RecordPublish(len(payload))
	return c.topic.Publish(ctx, payload)
}

// Next waits for the next inbound Envelope from another peer and records metrics.
func (c *Channel) Next(ctx context.Context) (*Envelope, error) {
	for {
		msg, err := c.sub.Next(ctx)
		if err != nil {
			return nil, err
		}
		if msg.ReceivedFrom == c.fabric.ID() {
			continue
		}
		c.fabric.Meter().RecordReceive(len(msg.Data))
		env := Envelope{
			Channel:   c.name,
			From:      msg.ReceivedFrom.String(),
			Payload:   msg.Data,
			Timestamp: time.Now().UTC(),
		}
		c.mailbox.Push(env)
		return &env, nil
	}
}
