// Package telemetry provides thread-safe usage metering for MeshX Fabric nodes.
package telemetry

import (
	"sync/atomic"
	"time"
)

// Snapshot captures point-in-time bandwidth and message counters for a namespace.
type Snapshot struct {
	Namespace         string    `json:"namespace"`
	MessagesPublished uint64    `json:"messagesPublished"`
	MessagesReceived  uint64    `json:"messagesReceived"`
	BytesOut          uint64    `json:"bytesOut"`
	BytesIn           uint64    `json:"bytesIn"`
	CapturedAt        time.Time `json:"capturedAt"`
}

// Meter tracks per-node message and byte throughput safely across goroutines.
type Meter struct {
	namespace string
	pubCount  atomic.Uint64
	subCount  atomic.Uint64
	bytesOut  atomic.Uint64
	bytesIn   atomic.Uint64
}

// NewMeter returns a fresh Meter scoped to the provided tenant namespace.
func NewMeter(namespace string) *Meter {
	return &Meter{namespace: namespace}
}

// RecordPublish increments outbound message and byte counters.
func (m *Meter) RecordPublish(bytes int) {
	m.pubCount.Add(1)
	if bytes > 0 {
		m.bytesOut.Add(uint64(bytes))
	}
}

// RecordReceive increments inbound message and byte counters.
func (m *Meter) RecordReceive(bytes int) {
	m.subCount.Add(1)
	if bytes > 0 {
		m.bytesIn.Add(uint64(bytes))
	}
}

// Snapshot returns a consistent copy of current usage counters.
func (m *Meter) Snapshot() Snapshot {
	return Snapshot{
		Namespace:         m.namespace,
		MessagesPublished: m.pubCount.Load(),
		MessagesReceived:  m.subCount.Load(),
		BytesOut:          m.bytesOut.Load(),
		BytesIn:           m.bytesIn.Load(),
		CapturedAt:        time.Now().UTC(),
	}
}
