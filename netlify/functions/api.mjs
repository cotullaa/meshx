import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const STARTED_AT = Date.now();
const STORE_PATH = '/tmp/meshx-store.json';

const PLANS = [
  {
    id: 'open',
    name: 'Open Core',
    priceMonthly: 0,
    maxNodes: 5,
    maxKeys: 3,
    monthlyMessages: 100_000,
    sla: 'Community',
    features: ['QUIC, WebTransport & TCP', 'Noise XX & TLS 1.3', 'Kademlia DHT & GossipSub'],
  },
  {
    id: 'cloud',
    name: 'Cloud Relay',
    priceMonthly: 249,
    maxNodes: 50,
    maxKeys: 25,
    monthlyMessages: 25_000_000,
    sla: '99.95% Uptime SLA',
    features: ['18 global low-latency PoPs', 'Managed bootstrap nodes', 'Priority AutoNAT & Relay v2'],
  },
  {
    id: 'dedicated',
    name: 'Dedicated Fabric',
    priceMonthly: 1490,
    maxNodes: 500,
    maxKeys: 100,
    monthlyMessages: 500_000_000,
    sla: '99.99% Custom SLA',
    features: ['VPC & air-gapped deploys', 'Custom transport tuning', 'Dedicated core engineering'],
  },
];

const GLOBAL_POPS = [
  { id: 'ap-south-1', city: 'Mumbai', region: 'Asia Pacific', baseLat: 11.2, baseLoad: 42 },
  { id: 'ap-south-2', city: 'Jamnagar', region: 'Asia Pacific', baseLat: 13.8, baseLoad: 28 },
  { id: 'ap-southeast-1', city: 'Singapore', region: 'Asia Pacific', baseLat: 14.6, baseLoad: 58 },
  { id: 'ap-northeast-1', city: 'Tokyo', region: 'Asia Pacific', baseLat: 17.4, baseLoad: 61 },
  { id: 'ap-southeast-2', city: 'Sydney', region: 'Asia Pacific', baseLat: 24.5, baseLoad: 34 },
  { id: 'ap-east-1', city: 'Hong Kong', region: 'Asia Pacific', baseLat: 16.9, baseLoad: 47 },
  { id: 'me-central-1', city: 'Dubai', region: 'Middle East', baseLat: 15.1, baseLoad: 49 },
  { id: 'me-south-1', city: 'Bahrain', region: 'Middle East', baseLat: 16.3, baseLoad: 31 },
  { id: 'eu-west-1', city: 'Dublin', region: 'Europe', baseLat: 19.2, baseLoad: 52 },
  { id: 'eu-west-2', city: 'London', region: 'Europe', baseLat: 18.4, baseLoad: 64 },
  { id: 'eu-central-1', city: 'Frankfurt', region: 'Europe', baseLat: 17.8, baseLoad: 69 },
  { id: 'eu-west-3', city: 'Paris', region: 'Europe', baseLat: 19.0, baseLoad: 45 },
  { id: 'eu-north-1', city: 'Stockholm', region: 'Europe', baseLat: 21.6, baseLoad: 33 },
  { id: 'us-east-1', city: 'N. Virginia', region: 'North America', baseLat: 22.4, baseLoad: 71 },
  { id: 'us-west-2', city: 'San Francisco', region: 'North America', baseLat: 27.9, baseLoad: 56 },
  { id: 'ca-central-1', city: 'Toronto', region: 'North America', baseLat: 23.8, baseLoad: 38 },
  { id: 'sa-east-1', city: 'Sao Paulo', region: 'South America', baseLat: 31.4, baseLoad: 41 },
  { id: 'af-south-1', city: 'Cape Town', region: 'Africa', baseLat: 29.2, baseLoad: 26 },
];

const SDK_FILES = [
  'go.mod',
  'meshx.go',
  'meshx_test.go',
  'meshdht/dht.go',
  'meshsub/pubsub.go',
  'cmd/meshx-relay/main.go',
  'examples/quickstart/main.go',
  'examples/pubsub-chat/main.go',
  'README.md',
  'LICENSE',
  'NOTICE',
];

const SESSION_SECRET = process.env.SESSION_SECRET || 'meshx-ephemeral-session-key-set-env-in-prod';
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);

function generatePeerId() {
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const bytes = crypto.randomBytes(38);
  let out = '12D3KooW';
  for (let i = 0; i < 44; i++) out += alphabet[bytes[i % bytes.length] % alphabet.length];
  return out;
}

function defaultStore() {
  return {
    users: [],
    keys: [],
    nodes: [
      {
        id: 'node_seed_01',
        userId: 'system',
        name: 'relay-mumbai-core',
        region: 'ap-south-1',
        peerId: generatePeerId(),
        transport: 'quic-v1 + webtransport',
        status: 'online',
        streams: 184,
        bandwidthMbps: 412,
        createdAt: new Date().toISOString(),
      },
      {
        id: 'node_seed_02',
        userId: 'system',
        name: 'bootstrap-frankfurt-01',
        region: 'eu-central-1',
        peerId: generatePeerId(),
        transport: 'quic-v1',
        status: 'online',
        streams: 312,
        bandwidthMbps: 785,
        createdAt: new Date().toISOString(),
      },
    ],
    messages: [],
    inquiries: [],
    stats: {
      totalMessagesRelayed: 4_821_340,
      totalTracesRun: 12_918,
    },
  };
}

function loadStore() {
  try {
    if (fs.existsSync(STORE_PATH)) {
      return { ...defaultStore(), ...JSON.parse(fs.readFileSync(STORE_PATH, 'utf8')) };
    }
  } catch {}
  return defaultStore();
}

function saveStore(s) {
  try {
    fs.writeFileSync(STORE_PATH, JSON.stringify(s), 'utf8');
  } catch {}
}

let store = loadStore();

// Lightweight per-IP rate limiting (sliding 60s window)
const rateBuckets = new Map();
function isRateLimited(ip, scope, limit = 30) {
  const now = Date.now();
  const key = `${ip}:${scope}`;
  const list = (rateBuckets.get(key) || []).filter((ts) => now - ts < 60_000);
  if (list.length >= limit) {
    rateBuckets.set(key, list);
    return true;
  }
  list.push(now);
  rateBuckets.set(key, list);
  return false;
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, stored) {
  const [salt, expectedHex] = String(stored || '').split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

function signSession(userId) {
  const payload = Buffer.from(JSON.stringify({ uid: userId, iat: Date.now() })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySession(token) {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return store.users.find((u) => u.id === data.uid) || null;
  } catch {
    return null;
  }
}

function hashApiKey(rawKey) {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

function parseCookies(header) {
  const out = {};
  String(header || '').split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > 0) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  });
  return out;
}

function getAuthContext(headers) {
  const auth = headers.get('authorization') || '';
  if (auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    if (token.startsWith('mx_live_')) {
      const key = store.keys.find((k) => k.hash === hashApiKey(token) && !k.revoked);
      if (key) {
        const user = store.users.find((u) => u.id === key.userId);
        return user ? { user, apiKey: key } : null;
      }
      return null;
    }
    const user = verifySession(token);
    if (user) return { user, apiKey: null };
  }
  const cookies = parseCookies(headers.get('cookie'));
  if (cookies.meshx_session) {
    const user = verifySession(cookies.meshx_session);
    if (user) return { user, apiKey: null };
  }
  return null;
}

function getLivePoPs() {
  const t = Date.now() / 1000;
  return GLOBAL_POPS.map((p, i) => {
    const jitter = Math.sin(t * 0.4 + i * 1.7) * 1.4;
    const loadJitter = Math.round(Math.cos(t * 0.25 + i * 1.1) * 6);
    const load = Math.max(8, Math.min(94, p.baseLoad + loadJitter));
    return {
      id: p.id,
      city: p.city,
      region: p.region,
      multiaddr: `/dnsaddr/${p.id}.relay.meshx.net/udp/443/quic-v1`,
      latencyMs: Number((p.baseLat + jitter).toFixed(1)),
      loadPct: load,
      activeStreams: Math.round(load * 14 + i * 17),
      status: load > 88 ? 'degraded' : 'operational',
    };
  });
}

function sanitizeUser(u) {
  return { id: u.id, name: u.name, email: u.email, plan: u.plan, createdAt: u.createdAt };
}

function findSdkFile(rel) {
  const candidates = [
    path.resolve(process.cwd(), 'sdk', rel),
    path.resolve('/var/task/sdk', rel),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

export default async (req, context) => {
  store = loadStore();
  const url = new URL(req.url);
  const rawPath = url.pathname;
  const p = rawPath.startsWith('/.netlify/functions/api')
    ? `/api${rawPath.slice('/.netlify/functions/api'.length)}`
    : rawPath;
  const method = req.method || 'GET';
  const origin = req.headers.get('origin') || '';
  const proto = req.headers.get('x-forwarded-proto') || url.protocol.replace(':', '');
  const secureFlag = proto === 'https' ? '; Secure' : '';
  const ip = context?.ip || req.headers.get('x-nf-client-connection-ip') || 'unknown';

  const corsHeaders = {
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  };
  if (origin && (ALLOWED_ORIGINS.length === 0 || ALLOWED_ORIGINS.includes(origin))) {
    corsHeaders['Access-Control-Allow-Origin'] = origin;
    corsHeaders['Access-Control-Allow-Credentials'] = 'true';
    corsHeaders['Access-Control-Allow-Methods'] = 'GET,POST,DELETE,OPTIONS';
    corsHeaders['Access-Control-Allow-Headers'] = 'Content-Type,Authorization';
  }

  const json = (status, data, extraHeaders = {}) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders, ...extraHeaders },
    });

  if (method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });

  const bodyJson = async () => {
    try {
      const txt = await req.text();
      return txt.trim() ? JSON.parse(txt) : {};
    } catch {
      throw new Error('Invalid JSON body');
    }
  };

  try {
    if (p === '/api/health' && method === 'GET') {
      return json(200, {
        status: 'operational',
        service: 'MeshX Cloud Control Plane (Serverless)',
        version: '2.4.0',
        runtime: 'netlify-functions',
        uptimeSec: Math.round((Date.now() - STARTED_AT) / 1000),
        timestamp: new Date().toISOString(),
      });
    }

    if (p === '/api/metrics' && method === 'GET') {
      const pops = getLivePoPs();
      const avgLatency = pops.reduce((a, x) => a + x.latencyMs, 0) / pops.length;
      const totalStreams = pops.reduce((a, x) => a + x.activeStreams, 0);
      return json(200, {
        popsOnline: pops.length,
        activeNodes: store.nodes.length,
        activeUsers: store.users.length,
        activeApiKeys: store.keys.filter((k) => !k.revoked).length,
        activeStreams: totalStreams,
        avgLatencyMs: Number(avgLatency.toFixed(1)),
        holePunchRatePct: 94.6,
        totalMessagesRelayed: store.stats.totalMessagesRelayed,
        totalTracesRun: store.stats.totalTracesRun,
      });
    }

    if (p === '/api/pops' && method === 'GET') {
      return json(200, { pops: getLivePoPs() });
    }

    if (p === '/api/billing/plans' && method === 'GET') {
      return json(200, { plans: PLANS, mode: 'sandbox' });
    }

    if (p === '/api/auth/register' && method === 'POST') {
      if (isRateLimited(ip, 'auth', 15)) return json(429, { error: 'Too many requests. Try again shortly.' });
      const body = await bodyJson();
      const name = String(body.name || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!name || !email || !email.includes('@') || password.length < 6) {
        return json(400, { error: 'Provide name, valid email, and password (6+ chars).' });
      }
      if (store.users.some((u) => u.email === email)) {
        return json(409, { error: 'An account with this email already exists.' });
      }
      const user = {
        id: `usr_${crypto.randomBytes(6).toString('hex')}`,
        name,
        email,
        passwordHash: hashPassword(password),
        plan: 'open',
        createdAt: new Date().toISOString(),
      };
      store.users.push(user);
      saveStore(store);
      const token = signSession(user.id);
      return json(201, { user: sanitizeUser(user), token }, {
        'Set-Cookie': `meshx_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${secureFlag}`,
      });
    }

    if (p === '/api/auth/login' && method === 'POST') {
      if (isRateLimited(ip, 'auth', 15)) return json(429, { error: 'Too many requests. Try again shortly.' });
      const body = await bodyJson();
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const user = store.users.find((u) => u.email === email);
      if (!user || !verifyPassword(password, user.passwordHash)) {
        return json(401, { error: 'Invalid email or password.' });
      }
      const token = signSession(user.id);
      return json(200, { user: sanitizeUser(user), token }, {
        'Set-Cookie': `meshx_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${secureFlag}`,
      });
    }

    if (p === '/api/auth/logout' && method === 'POST') {
      return json(200, { ok: true }, {
        'Set-Cookie': `meshx_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secureFlag}`,
      });
    }

    if (p === '/api/auth/me' && method === 'GET') {
      const auth = getAuthContext(req.headers);
      return json(200, { user: auth ? sanitizeUser(auth.user) : null });
    }

    if (p === '/api/keys' && method === 'GET') {
      const auth = getAuthContext(req.headers);
      if (!auth) return json(401, { error: 'Sign in to manage API keys.' });
      return json(200, {
        keys: store.keys.filter((k) => k.userId === auth.user.id && !k.revoked).map(({ hash, ...safe }) => safe),
      });
    }

    if (p === '/api/keys' && method === 'POST') {
      const auth = getAuthContext(req.headers);
      if (!auth) return json(401, { error: 'Sign in to create API keys.' });
      const body = await bodyJson();
      const rawKey = `mx_live_${crypto.randomBytes(20).toString('hex')}`;
      const record = {
        id: `key_${crypto.randomBytes(5).toString('hex')}`,
        userId: auth.user.id,
        label: String(body.label || 'Production Key').trim().slice(0, 60),
        prefix: `${rawKey.slice(0, 14)}…${rawKey.slice(-4)}`,
        hash: hashApiKey(rawKey),
        scopes: ['nodes:write', 'pubsub:publish', 'pops:read'],
        revoked: false,
        createdAt: new Date().toISOString(),
      };
      store.keys.push(record);
      saveStore(store);
      const { hash, ...safe } = record;
      return json(201, { key: safe, secret: rawKey });
    }

    if (p.startsWith('/api/keys/') && method === 'DELETE') {
      const auth = getAuthContext(req.headers);
      if (!auth) return json(401, { error: 'Authentication required.' });
      const id = p.slice('/api/keys/'.length);
      const key = store.keys.find((k) => k.id === id && k.userId === auth.user.id);
      if (!key) return json(404, { error: 'API key not found.' });
      key.revoked = true;
      saveStore(store);
      return json(200, { ok: true, id });
    }

    if (p === '/api/nodes' && method === 'GET') {
      const auth = getAuthContext(req.headers);
      const nodes = auth
        ? store.nodes.filter((n) => n.userId === auth.user.id || n.userId === 'system')
        : store.nodes.filter((n) => n.userId === 'system');
      return json(200, { nodes });
    }

    if (p === '/api/nodes' && method === 'POST') {
      const auth = getAuthContext(req.headers);
      if (!auth) return json(401, { error: 'Sign in to provision edge nodes.' });
      const body = await bodyJson();
      const region = GLOBAL_POPS.some((x) => x.id === body.region) ? body.region : 'ap-south-1';
      const node = {
        id: `node_${crypto.randomBytes(5).toString('hex')}`,
        userId: auth.user.id,
        name: String(body.name || 'edge-node').trim().replace(/[^a-zA-Z0-9._-]/g, '-').slice(0, 48),
        region,
        peerId: generatePeerId(),
        transport: String(body.transport || 'quic-v1 + webtransport').slice(0, 48),
        status: 'online',
        streams: Math.floor(12 + Math.random() * 48),
        bandwidthMbps: Math.floor(40 + Math.random() * 190),
        createdAt: new Date().toISOString(),
      };
      store.nodes.unshift(node);
      saveStore(store);
      return json(201, { node });
    }

    if (p.startsWith('/api/nodes/') && method === 'DELETE') {
      const auth = getAuthContext(req.headers);
      if (!auth) return json(401, { error: 'Authentication required.' });
      const id = p.slice('/api/nodes/'.length);
      const idx = store.nodes.findIndex((n) => n.id === id && n.userId === auth.user.id);
      if (idx === -1) return json(404, { error: 'Node not found.' });
      store.nodes.splice(idx, 1);
      saveStore(store);
      return json(200, { ok: true, id });
    }

    if (p === '/api/trace' && method === 'POST') {
      const body = await bodyJson();
      const pops = getLivePoPs();
      const pop = pops.find((x) => x.id === body.region) || pops[0];
      const peerId = generatePeerId();
      const shortId = `${peerId.slice(0, 12)}…${peerId.slice(-5)}`;
      const rtt = Number((pop.latencyMs + Math.random() * 2.4).toFixed(1));
      store.stats.totalTracesRun += 1;
      saveStore(store);
      const steps = [
        { level: 'info', ms: 0.0, text: `Resolve ${pop.multiaddr}` },
        { level: 'info', ms: Number((rtt * 0.25).toFixed(1)), text: `Dial UDP/443 QUIC v1 (${pop.city} · 0-RTT ticket)` },
        { level: 'ok',   ms: Number((rtt * 0.52).toFixed(1)), text: 'Session established · ALPN meshx/1.0' },
        { level: 'info', ms: Number((rtt * 0.68).toFixed(1)), text: 'Noise XX mutual peer handshake' },
        { level: 'ok',   ms: Number((rtt * 0.89).toFixed(1)), text: `Authenticated · ${shortId}` },
        { level: 'warn', ms: Number((rtt * 1.18).toFixed(1)), text: 'DCUtR direct UDP hole punch succeeded' },
        { level: 'ok',   ms: Number((rtt * 1.42).toFixed(1)), text: 'Direct P2P active · Yamux mux ready' },
      ];
      return json(200, { pop, peerId, rttMs: rtt, steps });
    }

    // Serverless-friendly SSE snapshot (EventSource auto-retries cleanly)
    if (p === '/api/pubsub/stream' && method === 'GET') {
      const chunk = `retry: 4000\ndata: ${JSON.stringify({ type: 'welcome', recent: store.messages.slice(0, 12) })}\n\n`;
      return new Response(chunk, {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          ...corsHeaders,
        },
      });
    }

    if (p === '/api/pubsub/publish' && method === 'POST') {
      if (isRateLimited(ip, 'pubsub', 40)) return json(429, { error: 'Rate limit reached.' });
      const body = await bodyJson();
      const topic = String(body.topic || 'meshx/public/events').trim().slice(0, 80);
      const auth = getAuthContext(req.headers);
      if (!topic.startsWith('meshx/public/') && !auth) {
        return json(401, { error: 'Sign in or use a Bearer mx_live_ key for private topics.' });
      }
      const msg = {
        id: `msg_${crypto.randomBytes(5).toString('hex')}`,
        topic,
        payload: body.payload ?? { text: 'ping' },
        sender: auth ? auth.user.name : 'public-sandbox',
        timestamp: new Date().toISOString(),
      };
      store.messages.unshift(msg);
      if (store.messages.length > 50) store.messages.length = 50;
      store.stats.totalMessagesRelayed += 1;
      saveStore(store);
      return json(201, { ok: true, message: msg });
    }

    if (p === '/api/billing/checkout' && method === 'POST') {
      const auth = getAuthContext(req.headers);
      if (!auth) return json(401, { error: 'Sign in to change your workspace plan.' });
      const body = await bodyJson();
      const plan = PLANS.find((pl) => pl.id === body.planId);
      if (!plan) return json(400, { error: 'Unknown plan ID.' });
      auth.user.plan = plan.id;
      saveStore(store);
      return json(200, { ok: true, sandbox: true, message: `Sandbox upgrade applied: ${plan.name}`, user: sanitizeUser(auth.user), plan });
    }

    if (p === '/api/contact' && method === 'POST') {
      if (isRateLimited(ip, 'contact', 10)) return json(429, { error: 'Too many inquiries. Try later.' });
      const body = await bodyJson();
      const name = String(body.name || '').trim();
      const email = String(body.email || '').trim();
      const message = String(body.message || '').trim();
      if (!name || !email || !email.includes('@') || !message) {
        return json(400, { error: 'Name, valid email, and message are required.' });
      }
      const inq = {
        id: `inq_${crypto.randomBytes(5).toString('hex')}`,
        name,
        email,
        company: String(body.company || '').trim(),
        message: message.slice(0, 1500),
        createdAt: new Date().toISOString(),
      };
      store.inquiries.unshift(inq);
      saveStore(store);
      return json(201, { ok: true, id: inq.id, message: 'Inquiry logged. MeshX engineering will follow up.' });
    }

    if (p === '/api/sdk/manifest' && method === 'GET') {
      const files = SDK_FILES.map((rel) => {
        const full = findSdkFile(rel);
        return {
          path: rel,
          size: full ? fs.statSync(full).size : 0,
          url: `/api/sdk/download/${rel}`,
        };
      });
      return json(200, {
        module: 'github.com/cotullaa/meshx/sdk',
        version: '2.4.0',
        goVersion: '1.22+',
        installCmd: 'go get github.com/cotullaa/meshx/sdk@latest',
        files,
      });
    }

    if (p.startsWith('/api/sdk/download/') && method === 'GET') {
      const rel = decodeURIComponent(p.slice('/api/sdk/download/'.length));
      if (!SDK_FILES.includes(rel)) return json(404, { error: 'SDK file not found.' });
      const full = findSdkFile(rel);
      if (!full) return json(404, { error: 'SDK file unavailable in bundle.' });
      return new Response(fs.readFileSync(full), {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Content-Disposition': `inline; filename="${path.basename(full)}"`,
          ...corsHeaders,
        },
      });
    }

    return json(404, { error: `Unknown API route: ${method} ${p}` });
  } catch (err) {
    return json(400, { error: err.message || 'Bad Request' });
  }
};
