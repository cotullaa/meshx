// Package cloud provides the MeshX Cloud control plane REST client.
package cloud

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"
)

// PoP represents a MeshX Cloud Relay point of presence.
type PoP struct {
	ID            string  `json:"id"`
	City          string  `json:"city"`
	Region        string  `json:"region"`
	Multiaddr     string  `json:"multiaddr"`
	LatencyMS     float64 `json:"latencyMs"`
	ActiveStreams int     `json:"activeStreams"`
	Status        string  `json:"status"`
}

// UsageReport summarizes tenant throughput and quota consumption.
type UsageReport struct {
	Plan             string  `json:"plan"`
	MessagesRelayed  int64   `json:"messagesRelayed"`
	EstimatedBytesMB float64 `json:"estimatedBytesMB"`
	ActiveNodes      int     `json:"activeNodes"`
	ACLTokens        int     `json:"aclTokens"`
	Webhooks         int     `json:"webhooks"`
	QuotaUsedPct     float64 `json:"quotaUsedPct"`
}

// Client communicates with a MeshX Cloud control plane API.
type Client struct {
	BaseURL    string
	APIKey     string
	HTTPClient *http.Client
}

// NewClient initializes a MeshX Cloud API client.
func NewClient(baseURL, apiKey string) *Client {
	return &Client{
		BaseURL: strings.TrimRight(baseURL, "/"),
		APIKey:  apiKey,
		HTTPClient: &http.Client{
			Timeout: 10 * time.Second,
		},
	}
}

func (c *Client) do(ctx context.Context, method, path string, in, out any) error {
	var body *bytes.Reader
	if in != nil {
		b, err := json.Marshal(in)
		if err != nil {
			return err
		}
		body = bytes.NewReader(b)
	} else {
		body = bytes.NewReader(nil)
	}
	req, err := http.NewRequestWithContext(ctx, method, c.BaseURL+path, body)
	if err != nil {
		return err
	}
	if in != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if c.APIKey != "" {
		req.Header.Set("Authorization", "Bearer "+c.APIKey)
	}
	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("meshx cloud %s %s returned HTTP %d", method, path, resp.StatusCode)
	}
	if out != nil {
		return json.NewDecoder(resp.Body).Decode(out)
	}
	return nil
}

// ListPoPs fetches live global relay PoPs.
func (c *Client) ListPoPs(ctx context.Context) ([]PoP, error) {
	var payload struct {
		PoPs []PoP `json:"pops"`
	}
	if err := c.do(ctx, http.MethodGet, "/api/pops", nil, &payload); err != nil {
		return nil, err
	}
	return payload.PoPs, nil
}

// Publish sends a message to a MeshX PubSub channel.
func (c *Client) Publish(ctx context.Context, topic string, data any) error {
	return c.do(ctx, http.MethodPost, "/api/pubsub/publish", map[string]any{
		"topic":   topic,
		"payload": data,
	}, nil)
}

// GetUsage fetches workspace usage metrics and quota consumption.
func (c *Client) GetUsage(ctx context.Context) (*UsageReport, error) {
	var out UsageReport
	if err := c.do(ctx, http.MethodGet, "/api/usage", nil, &out); err != nil {
		return nil, err
	}
	return &out, nil
}
