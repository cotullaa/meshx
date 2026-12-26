import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 9090;
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
const SESSION_SECRET_ENV = process.env.SESSION_SECRET || '';
const DATA_DIR = path.join(__dirname, 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');
const SDK_DIR = path.join(__dirname, 'sdk');
const STARTED_AT = Date.now();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.go': 'text/plain; charset=utf-8',
  '.mod': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.yml': 'text/yaml; charset=utf-8',
  '.ico': 'image/x-icon',
};

const PLANS = [
  {
    id: 'open',
    name: 'Starter (Open Core)',
    priceMonthly: 0,
    maxNodes: 5,
    maxKeys: 3,
    monthlyMessages: 100_000,
    sla: 'Community',
    features: ['MeshX Go SDK & QUIC/WebTransport', 'Noise XX & TLS 1.3 encryption', 'In-memory offline mailbox'],
  },
  {
    id: 'cloud',
    name: 'Cloud Relay',
    priceMonthly: 249,
    maxNodes: 50,
    maxKeys: 25,
    monthlyMessages: 25_000_000,
    sla: '99.95% Uptime SLA',
    features: ['Priority 18 global relay PoPs', '30-day persistent offline mailbox', 'Webhook retries, DLQ & team RBAC'],
  },
  {
    id: 'dedicated',
    name: 'Enterprise',
    priceMonthly: 1490,
    maxNodes: 500,
    maxKeys: 100,
    monthlyMessages: 500_000_000,
    sla: '99.99% Custom SLA',
    features: ['Private VPC & air-gapped relays', 'SAML/OIDC SSO & immutable audit logs', 'Hard geo-fencing (DPDP / GDPR)'],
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

// ---------- Persistence Layer (data/store.json) ----------
function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function defaultStore() {
  return {
    secret: crypto.randomBytes(32).toString('hex'),
    users: [],
    keys: [],
    nodes: [],
    aclTokens: [],
    webhooks: [],
    messages: [],
    inquiries: [],
    stats: {
      totalMessagesRelayed: 4_821_340,
      totalBytesRelayed: 1_248_900_000,
      totalTracesRun: 12_918,
    },
  };
}

function loadStore() {
  ensureDir(DATA_DIR);
  if (!fs.existsSync(STORE_PATH)) {
    const fresh = defaultStore();
    saveStore(fresh);
    return fresh;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
    return { ...defaultStore(), ...parsed };
  } catch {
    return defaultStore();
  }
}

function saveStore(store) {
  ensureDir(DATA_DIR);
  const tmp = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmp, STORE_PATH);
}

const store = loadStore();

// Seed a default showcase node list only when empty
if (store.nodes.length === 0) {
  store.nodes.push({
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
  });
  store.nodes.push({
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
  });
  saveStore(store);
}

// ---------- Crypto Helpers ----------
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
  const secret = SESSION_SECRET_ENV || store.secret;
  const payload = Buffer.from(JSON.stringify({ uid: userId, iat: Date.now() })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySession(token) {
  if (!token || !token.includes('.')) return null;
  const secret = SESSION_SECRET_ENV || store.secret;
  const [payload, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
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

function generatePeerId() {
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const bytes = crypto.randomBytes(38);
  let out = '12D3KooW';
  for (let i = 0; i < 44; i++) out += alphabet[bytes[i % bytes.length] % alphabet.length];
  return out;
}

// ---------- HTTP Helpers ----------
function parseCookies(req) {
  const raw = req.headers.cookie || '';
  const out = {};
  raw.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > 0) {
      out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  });
  return out;
}

function getAuthContext(req) {
  // Check Bearer token first (either session token or mx_live_ API key)
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    if (token.startsWith('mx_live_')) {
      const hash = hashApiKey(token);
      const key = store.keys.find((k) => k.hash === hash && !k.revoked);
      if (key) {
        const user = store.users.find((u) => u.id === key.userId);
        key.lastUsedAt = new Date().toISOString();
        return user ? { user, apiKey: key } : null;
      }
      return null;
    }
    const user = verifySession(token);
    if (user) return { user, apiKey: null };
  }
  const cookies = parseCookies(req);
  if (cookies.meshx_session) {
    const user = verifySession(cookies.meshx_session);
    if (user) return { user, apiKey: null };
  }
  return null;
}

function readJsonBody(req, maxBytes = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let body = '';
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      body += chunk;
    });
    req.on('end', () => {
      if (!body.trim()) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(JSON.stringify(data));
}

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    plan: user.plan,
    createdAt: user.createdAt,
  };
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

// ---------- Live SSE PubSub Bus ----------
const sseClients = new Set();

function broadcastEvent(msg) {
  const payload = `data: ${JSON.stringify(msg)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

// ---------- SDK File Listing ----------
const SDK_FILES = [
  'go.mod',
  'config.go',
  'fabric.go',
  'meshx_test.go',
  'identity/token.go',
  'identity/token_test.go',
  'overlay/policy.go',
  'channels/channel.go',
  'telemetry/meter.go',
  'cloud/client.go',
  'cmd/meshx-relay/main.go',
  'examples/quickstart/main.go',
  'examples/pubsub-chat/main.go',
  'README.md',
  'LICENSE',
  'NOTICE',
];

// ---------- Rate Limiting & API Router ----------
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

async function handleApi(req, res, urlObj) {
  const p = urlObj.pathname;
  const method = req.method || 'GET';
  const reqOrigin = req.headers.origin || '';
  const clientIp = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'local').toString().split(',')[0].trim();
  const isHttps = req.headers['x-forwarded-proto'] === 'https' || process.env.NODE_ENV === 'production';
  const secureAttr = isHttps ? '; Secure' : '';

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  if (reqOrigin && (ALLOWED_ORIGINS.length === 0 || ALLOWED_ORIGINS.includes(reqOrigin))) {
    res.setHeader('Access-Control-Allow-Origin', reqOrigin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  }
  if (method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    // Health
    if (p === '/api/health' && method === 'GET') {
      return sendJson(res, 200, {
        status: 'operational',
        service: 'MeshX Cloud Control Plane',
        version: '2.5.0',
        uptimeSec: Math.round((Date.now() - STARTED_AT) / 1000),
        timestamp: new Date().toISOString(),
      });
    }

    // Metrics
    if (p === '/api/metrics' && method === 'GET') {
      const pops = getLivePoPs();
      const avgLatency = pops.reduce((acc, x) => acc + x.latencyMs, 0) / pops.length;
      const totalStreams = pops.reduce((acc, x) => acc + x.activeStreams, 0);
      return sendJson(res, 200, {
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

    // Global PoPs
    if (p === '/api/pops' && method === 'GET') {
      return sendJson(res, 200, { pops: getLivePoPs() });
    }

    // Billing Plans
    if (p === '/api/billing/plans' && method === 'GET') {
      return sendJson(res, 200, { plans: PLANS, mode: 'sandbox' });
    }

    // Auth: Register
    if (p === '/api/auth/register' && method === 'POST') {
      if (isRateLimited(clientIp, 'auth', 20)) return sendJson(res, 429, { error: 'Too many requests. Try again shortly.' });
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!name || !email || !email.includes('@') || password.length < 6) {
        return sendJson(res, 400, { error: 'Provide name, valid email, and password (6+ chars).' });
      }
      if (store.users.some((u) => u.email === email)) {
        return sendJson(res, 409, { error: 'An account with this email already exists.' });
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
      return sendJson(
        res,
        201,
        { user: sanitizeUser(user), token },
        { 'Set-Cookie': `meshx_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${secureAttr}` }
      );
    }

    // Auth: Login
    if (p === '/api/auth/login' && method === 'POST') {
      if (isRateLimited(clientIp, 'auth', 20)) return sendJson(res, 429, { error: 'Too many requests. Try again shortly.' });
      const body = await readJsonBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const user = store.users.find((u) => u.email === email);
      if (!user || !verifyPassword(password, user.passwordHash)) {
        return sendJson(res, 401, { error: 'Invalid email or password.' });
      }
      const token = signSession(user.id);
      return sendJson(
        res,
        200,
        { user: sanitizeUser(user), token },
        { 'Set-Cookie': `meshx_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${secureAttr}` }
      );
    }

    // Auth: Logout
    if (p === '/api/auth/logout' && method === 'POST') {
      return sendJson(
        res,
        200,
        { ok: true },
        { 'Set-Cookie': `meshx_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secureAttr}` }
      );
    }

    // Auth: Me
    if (p === '/api/auth/me' && method === 'GET') {
      const auth = getAuthContext(req);
      if (!auth) return sendJson(res, 200, { user: null });
      return sendJson(res, 200, { user: sanitizeUser(auth.user) });
    }

    // API Keys (Auth required)
    if (p === '/api/keys' && method === 'GET') {
      const auth = getAuthContext(req);
      if (!auth) return sendJson(res, 401, { error: 'Sign in to manage API keys.' });
      const keys = store.keys
        .filter((k) => k.userId === auth.user.id && !k.revoked)
        .map(({ hash, ...safe }) => safe);
      return sendJson(res, 200, { keys });
    }

    if (p === '/api/keys' && method === 'POST') {
      const auth = getAuthContext(req);
      if (!auth) return sendJson(res, 401, { error: 'Sign in to create API keys.' });
      const body = await readJsonBody(req);
      const label = String(body.label || 'Production Key').trim().slice(0, 60);
      const scopes = Array.isArray(body.scopes) && body.scopes.length
        ? body.scopes.map(String)
        : ['nodes:write', 'pubsub:publish', 'pops:read'];
      const rawKey = `mx_live_${crypto.randomBytes(20).toString('hex')}`;
      const record = {
        id: `key_${crypto.randomBytes(5).toString('hex')}`,
        userId: auth.user.id,
        label,
        prefix: `${rawKey.slice(0, 14)}…${rawKey.slice(-4)}`,
        hash: hashApiKey(rawKey),
        scopes,
        revoked: false,
        createdAt: new Date().toISOString(),
        lastUsedAt: null,
      };
      store.keys.push(record);
      saveStore(store);
      const { hash, ...safe } = record;
      return sendJson(res, 201, { key: safe, secret: rawKey });
    }

    if (p.startsWith('/api/keys/') && method === 'DELETE') {
      const auth = getAuthContext(req);
      if (!auth) return sendJson(res, 401, { error: 'Authentication required.' });
      const keyId = p.slice('/api/keys/'.length);
      const key = store.keys.find((k) => k.id === keyId && k.userId === auth.user.id);
      if (!key) return sendJson(res, 404, { error: 'API key not found.' });
      key.revoked = true;
      saveStore(store);
      return sendJson(res, 200, { ok: true, id: keyId });
    }

    // Nodes (GET shows user nodes + public showcase seeds; POST/DELETE require auth)
    if (p === '/api/nodes' && method === 'GET') {
      const auth = getAuthContext(req);
      const nodes = auth
        ? store.nodes.filter((n) => n.userId === auth.user.id || n.userId === 'system')
        : store.nodes.filter((n) => n.userId === 'system');
      return sendJson(res, 200, { nodes });
    }

    if (p === '/api/nodes' && method === 'POST') {
      const auth = getAuthContext(req);
      if (!auth) return sendJson(res, 401, { error: 'Sign in to provision edge nodes.' });
      const body = await readJsonBody(req);
      const name = String(body.name || 'edge-node').trim().replace(/[^a-zA-Z0-9._-]/g, '-').slice(0, 48);
      const region = GLOBAL_POPS.some((x) => x.id === body.region) ? body.region : 'ap-south-1';
      const transport = String(body.transport || 'quic-v1 + webtransport').slice(0, 48);
      const plan = PLANS.find((pl) => pl.id === auth.user.plan) || PLANS[0];
      const ownedCount = store.nodes.filter((n) => n.userId === auth.user.id).length;
      if (ownedCount >= plan.maxNodes) {
        return sendJson(res, 403, { error: `Plan limit reached (${plan.maxNodes} nodes). Upgrade in Billing.` });
      }
      const node = {
        id: `node_${crypto.randomBytes(5).toString('hex')}`,
        userId: auth.user.id,
        name: name || 'edge-node',
        region,
        peerId: generatePeerId(),
        transport,
        status: 'online',
        streams: Math.floor(12 + Math.random() * 48),
        bandwidthMbps: Math.floor(40 + Math.random() * 190),
        createdAt: new Date().toISOString(),
      };
      store.nodes.unshift(node);
      saveStore(store);
      broadcastEvent({
        id: `evt_${Date.now()}`,
        topic: 'meshx/system/nodes',
        payload: { event: 'node.provisioned', name: node.name, region: node.region, peerId: node.peerId.slice(0, 16) },
        sender: 'control-plane',
        timestamp: new Date().toISOString(),
      });
      return sendJson(res, 201, { node });
    }

    if (p.startsWith('/api/nodes/') && method === 'DELETE') {
      const auth = getAuthContext(req);
      if (!auth) return sendJson(res, 401, { error: 'Authentication required.' });
      const nodeId = p.slice('/api/nodes/'.length);
      const idx = store.nodes.findIndex((n) => n.id === nodeId && n.userId === auth.user.id);
      if (idx === -1) return sendJson(res, 404, { error: 'Node not found or owned by system.' });
      const [removed] = store.nodes.splice(idx, 1);
      saveStore(store);
      return sendJson(res, 200, { ok: true, id: removed.id });
    }

    // Live Handshake Trace
    if (p === '/api/trace' && method === 'POST') {
      const body = await readJsonBody(req);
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
      return sendJson(res, 200, { pop, peerId, rttMs: rtt, steps });
    }

    // PubSub SSE Stream
    if (p === '/api/pubsub/stream' && method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });
      res.write(`data: ${JSON.stringify({ type: 'welcome', recent: store.messages.slice(0, 12) })}\n\n`);
      sseClients.add(res);
      const keepAlive = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          clearInterval(keepAlive);
          sseClients.delete(res);
        }
      }, 25_000);
      req.on('close', () => {
        clearInterval(keepAlive);
        sseClients.delete(res);
      });
      return;
    }

    // PubSub Publish (allows signed-in user, valid API key, or public demo topic meshx/public/*)
    if (p === '/api/pubsub/publish' && method === 'POST') {
      if (isRateLimited(clientIp, 'pubsub', 60)) return sendJson(res, 429, { error: 'Rate limit reached.' });
      const body = await readJsonBody(req);
      const topic = String(body.topic || 'meshx/public/events').trim().slice(0, 80);
      const auth = getAuthContext(req);
      if (!topic.startsWith('meshx/public/') && !auth) {
        return sendJson(res, 401, { error: 'Sign in or use a Bearer mx_live_ key for private topics.' });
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
      broadcastEvent(msg);
      return sendJson(res, 201, { ok: true, message: msg, subscribers: sseClients.size });
    }

    // Sandbox Billing Checkout
    if (p === '/api/billing/checkout' && method === 'POST') {
      const auth = getAuthContext(req);
      if (!auth) return sendJson(res, 401, { error: 'Sign in to change your workspace plan.' });
      const body = await readJsonBody(req);
      const plan = PLANS.find((pl) => pl.id === body.planId);
      if (!plan) return sendJson(res, 400, { error: 'Unknown plan ID.' });
      auth.user.plan = plan.id;
      saveStore(store);
      return sendJson(res, 200, {
        ok: true,
        sandbox: true,
        message: `Sandbox upgrade applied: ${plan.name}`,
        user: sanitizeUser(auth.user),
        plan,
      });
    }

    // Enterprise Contact Inquiry
    if (p === '/api/contact' && method === 'POST') {
      if (isRateLimited(clientIp, 'contact', 10)) return sendJson(res, 429, { error: 'Too many inquiries. Try later.' });
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      const email = String(body.email || '').trim();
      const company = String(body.company || '').trim();
      const message = String(body.message || '').trim();
      if (!name || !email || !email.includes('@') || !message) {
        return sendJson(res, 400, { error: 'Name, valid email, and message are required.' });
      }
      const inq = {
        id: `inq_${crypto.randomBytes(5).toString('hex')}`,
        name,
        email,
        company,
        message: message.slice(0, 1500),
        createdAt: new Date().toISOString(),
      };
      store.inquiries.unshift(inq);
      saveStore(store);
      return sendJson(res, 201, { ok: true, id: inq.id, message: 'Inquiry logged. MeshX engineering will follow up.' });
    }

    if (p === '/api/contact' && method === 'GET') {
      const auth = getAuthContext(req);
      if (!auth) return sendJson(res, 401, { error: 'Sign in to view inquiries.' });
      return sendJson(res, 200, { inquiries: store.inquiries.slice(0, 20) });
    }

    // ---------- v2.5.0: Usage Metering, ACL Capability Tokens & Webhooks ----------
    if (p === '/api/usage' && method === 'GET') {
      const auth = getAuthContext(req);
      const planId = auth ? auth.user.plan : 'open';
      const plan = PLANS.find((pl) => pl.id === planId) || PLANS[0];
      const msgCount = store.stats.totalMessagesRelayed || 0;
      const bytes = store.stats.totalBytesRelayed || msgCount * 256;
      const userAclCount = auth ? (store.aclTokens || []).filter((t) => t.userId === auth.user.id && !t.revoked).length : 0;
      const userHookCount = auth ? (store.webhooks || []).filter((w) => w.userId === auth.user.id).length : 0;
      return sendJson(res, 200, {
        plan: plan.name,
        planId: plan.id,
        messagesRelayed: msgCount,
        estimatedBytesMB: Number((bytes / (1024 * 1024)).toFixed(2)),
        activeNodes: store.nodes.length,
        aclTokens: userAclCount,
        webhooks: userHookCount,
        monthlyLimit: plan.monthlyMessages,
        quotaUsedPct: Number(Math.min(100, ((store.messages.length * 100) / Math.max(1, plan.monthlyMessages)) * 100).toFixed(4)),
      });
    }

    if (p === '/api/acl/tokens' && method === 'GET') {
      const auth = getAuthContext(req);
      if (!auth) return sendJson(res, 401, { error: 'Sign in to view ACL tokens.' });
      const tokens = (store.aclTokens || [])
        .filter((t) => t.userId === auth.user.id && !t.revoked)
        .map(({ token, ...safe }) => safe);
      return sendJson(res, 200, { tokens });
    }

    if (p === '/api/acl/tokens' && method === 'POST') {
      const auth = getAuthContext(req);
      if (!auth) return sendJson(res, 401, { error: 'Sign in to issue ACL capability tokens.' });
      const body = await readJsonBody(req);
      const namespace = String(body.namespace || 'default/*').trim().slice(0, 64);
      const peerId = String(body.peerId || '*').trim().slice(0, 80);
      const ttlHours = Math.max(1, Math.min(8760, Number(body.ttlHours) || 24));
      const nowSec = Math.floor(Date.now() / 1000);
      const claims = {
        ns: namespace,
        pid: peerId || '*',
        scopes: ['join', 'publish', 'subscribe'],
        iat: nowSec,
        exp: nowSec + ttlHours * 3600,
      };
      const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
      const sig = crypto.createHmac('sha256', SESSION_SECRET_ENV || store.secret).update(payload).digest('base64url');
      const rawToken = `mxcap_${payload}.${sig}`;
      const record = {
        id: `acl_${crypto.randomBytes(5).toString('hex')}`,
        userId: auth.user.id,
        namespace,
        peerId: claims.pid,
        expiresAt: new Date(claims.exp * 1000).toISOString(),
        preview: `${rawToken.slice(0, 18)}…${rawToken.slice(-6)}`,
        token: rawToken,
        revoked: false,
        createdAt: new Date().toISOString(),
      };
      if (!store.aclTokens) store.aclTokens = [];
      store.aclTokens.unshift(record);
      saveStore(store);
      const { token, ...safe } = record;
      return sendJson(res, 201, { record: safe, token: rawToken });
    }

    if (p.startsWith('/api/acl/tokens/') && method === 'DELETE') {
      const auth = getAuthContext(req);
      if (!auth) return sendJson(res, 401, { error: 'Authentication required.' });
      const id = p.slice('/api/acl/tokens/'.length);
      const tok = (store.aclTokens || []).find((t) => t.id === id && t.userId === auth.user.id);
      if (!tok) return sendJson(res, 404, { error: 'ACL token not found.' });
      tok.revoked = true;
      saveStore(store);
      return sendJson(res, 200, { ok: true, id });
    }

    if (p === '/api/webhooks' && method === 'GET') {
      const auth = getAuthContext(req);
      if (!auth) return sendJson(res, 401, { error: 'Sign in to manage webhooks.' });
      const webhooks = (store.webhooks || [])
        .filter((w) => w.userId === auth.user.id)
        .map(({ secret, ...safe }) => safe);
      return sendJson(res, 200, { webhooks });
    }

    if (p === '/api/webhooks' && method === 'POST') {
      const auth = getAuthContext(req);
      if (!auth) return sendJson(res, 401, { error: 'Sign in to register webhooks.' });
      const body = await readJsonBody(req);
      const urlStr = String(body.url || '').trim();
      if (!/^https?:\/\/.+/.test(urlStr)) {
        return sendJson(res, 400, { error: 'Provide a valid http:// or https:// webhook URL.' });
      }
      const channel = String(body.channel || 'meshx/*').trim().slice(0, 64);
      const secret = `whsec_${crypto.randomBytes(16).toString('hex')}`;
      const hook = {
        id: `wh_${crypto.randomBytes(5).toString('hex')}`,
        userId: auth.user.id,
        url: urlStr,
        channel,
        secret,
        deliveries: 0,
        status: 'active',
        createdAt: new Date().toISOString(),
      };
      if (!store.webhooks) store.webhooks = [];
      store.webhooks.unshift(hook);
      saveStore(store);
      const { secret: _s, ...safe } = hook;
      return sendJson(res, 201, { webhook: safe, signingSecret: secret });
    }

    if (p.startsWith('/api/webhooks/') && method === 'DELETE') {
      const auth = getAuthContext(req);
      if (!auth) return sendJson(res, 401, { error: 'Authentication required.' });
      const id = p.slice('/api/webhooks/'.length);
      const idx = (store.webhooks || []).findIndex((w) => w.id === id && w.userId === auth.user.id);
      if (idx === -1) return sendJson(res, 404, { error: 'Webhook not found.' });
      store.webhooks.splice(idx, 1);
      saveStore(store);
      return sendJson(res, 200, { ok: true, id });
    }

    // SDK Manifest & File Downloads
    if (p === '/api/sdk/manifest' && method === 'GET') {
      const files = SDK_FILES.filter((rel) => fs.existsSync(path.join(SDK_DIR, rel))).map((rel) => ({
        path: rel,
        size: fs.statSync(path.join(SDK_DIR, rel)).size,
        url: `/api/sdk/download/${rel}`,
      }));
      return sendJson(res, 200, {
        module: 'github.com/cotullaa/meshx/sdk',
        version: '2.5.0',
        goVersion: '1.22+',
        installCmd: 'go get github.com/cotullaa/meshx/sdk@v2.5.0',
        files,
      });
    }

    if (p.startsWith('/api/sdk/download/') && method === 'GET') {
      const rel = decodeURIComponent(p.slice('/api/sdk/download/'.length));
      if (!SDK_FILES.includes(rel)) {
        return sendJson(res, 404, { error: 'SDK file not found.' });
      }
      const target = path.join(SDK_DIR, rel);
      const data = fs.readFileSync(target);
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(target).toLowerCase()] || 'text/plain; charset=utf-8',
        'Content-Disposition': `inline; filename="${path.basename(target)}"`,
      });
      res.end(data);
      return;
    }

    return sendJson(res, 404, { error: `Unknown API route: ${method} ${p}` });
  } catch (err) {
    return sendJson(res, 400, { error: err.message || 'Bad Request' });
  }
}

// ---------- Static Server ----------
const server = http.createServer((req, res) => {
  const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (urlObj.pathname.startsWith('/api/')) {
    handleApi(req, res, urlObj);
    return;
  }

  let relPath = urlObj.pathname === '/' ? 'index.html' : urlObj.pathname.replace(/^\/+/, '');
  if (relPath === 'console' || relPath === 'console/') relPath = 'console.html';
  if (relPath === 'reel' || relPath === 'reel/') relPath = 'reel.html';

  const fullPath = path.resolve(__dirname, relPath);
  if (!fullPath.startsWith(__dirname) || fullPath.startsWith(DATA_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(fullPath, (err, data) => {
    if (err) {
      res.writeHead(err.code === 'ENOENT' ? 404 : 500);
      res.end(err.code === 'ENOENT' ? 'Not Found' : 'Server Error');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log(`MeshX Platform (Site + Cloud Console + APIs) live at http://localhost:${PORT}`);
});
