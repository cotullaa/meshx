// ---------- Shared State ----------
let currentUser = null;
let authMode = 'login';
let popsCache = [];

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const toastEl = document.getElementById('toast');
let toastTimer = null;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 3000);
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

// ---------- Tabs Navigation ----------
function activateView(name) {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.view === name));
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${name}`));
  if (name === 'nodes') loadNodes();
  if (name === 'acl') loadAclTokens();
  if (name === 'webhooks') loadWebhooks();
  if (name === 'keys') loadKeys();
  if (name === 'billing') loadPlans();
  if (name === 'sdk') loadSdk();
}

document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => activateView(btn.dataset.view));
});

if (location.hash) {
  const h = location.hash.slice(1);
  if (['overview', 'nodes', 'acl', 'webhooks', 'keys', 'pubsub', 'billing', 'sdk'].includes(h)) activateView(h);
}

// ---------- Auth Modal ----------
const authBtn = document.getElementById('auth-btn');
const authModal = document.getElementById('auth-modal');
const authClose = document.getElementById('auth-close');
const authTitle = document.getElementById('auth-title');
const authName = document.getElementById('auth-name');
const authEmail = document.getElementById('auth-email');
const authPass = document.getElementById('auth-pass');
const authSubmit = document.getElementById('auth-submit');
const authSwitch = document.getElementById('auth-switch');
const authErr = document.getElementById('auth-err');
const authForm = document.getElementById('auth-form');

function updateAuthUI() {
  if (currentUser) {
    authBtn.textContent = `${currentUser.name} · Sign out`;
  } else {
    authBtn.textContent = 'Sign in';
  }
  const badge = document.getElementById('current-plan-badge');
  if (badge) badge.textContent = currentUser ? `Plan: ${currentUser.plan.toUpperCase()}` : 'Plan: Guest';
}

function openAuthModal(mode = 'login') {
  authMode = mode;
  authErr.textContent = '';
  const isReg = mode === 'register';
  authTitle.textContent = isReg ? 'Create MeshX Account' : 'Sign in to MeshX';
  authName.classList.toggle('hidden', !isReg);
  authName.required = isReg;
  authSubmit.textContent = isReg ? 'Create account' : 'Sign in';
  authSwitch.textContent = isReg ? 'Already have an account? Sign in' : 'Need an account? Create one';
  authModal.classList.remove('hidden');
}

authBtn.addEventListener('click', async () => {
  if (currentUser) {
    await api('/api/auth/logout', { method: 'POST' });
    currentUser = null;
    updateAuthUI();
    toast('Signed out');
    loadNodes();
    loadKeys();
    loadPlans();
  } else {
    openAuthModal('login');
  }
});

authClose.addEventListener('click', () => authModal.classList.add('hidden'));
authSwitch.addEventListener('click', () => openAuthModal(authMode === 'login' ? 'register' : 'login'));

authForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  authErr.textContent = '';
  try {
    const endpoint = authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
    const body = { email: authEmail.value, password: authPass.value };
    if (authMode === 'register') body.name = authName.value;
    const data = await api(endpoint, { method: 'POST', body: JSON.stringify(body) });
    currentUser = data.user;
    authModal.classList.add('hidden');
    authForm.reset();
    updateAuthUI();
    toast(`Welcome, ${currentUser.name}`);
    loadNodes();
    loadKeys();
    loadPlans();
  } catch (err) {
    authErr.textContent = err.message;
  }
});

async function checkSession() {
  const data = await api('/api/auth/me').catch(() => ({ user: null }));
  currentUser = data.user;
  updateAuthUI();
}

// ---------- Overview & PoPs ----------
async function loadOverview() {
  const [m, p] = await Promise.all([api('/api/metrics'), api('/api/pops')]);
  document.getElementById('k-pops').textContent = m.popsOnline;
  document.getElementById('k-nodes').textContent = m.activeNodes;
  document.getElementById('k-lat').textContent = `${m.avgLatencyMs}ms`;
  document.getElementById('k-msgs').textContent = m.totalMessagesRelayed.toLocaleString();

  popsCache = p.pops;
  const grid = document.getElementById('pops-grid');
  grid.innerHTML = p.pops.map((pop) => `
    <div class="pop-card">
      <div class="pop-top">
        <span class="pop-city">${pop.city}</span>
        <span class="pop-lat">${pop.latencyMs}ms</span>
      </div>
      <div class="pop-id">${pop.id} · ${pop.activeStreams} streams</div>
      <div class="load-track"><div class="load-fill" style="width:${pop.loadPct}%"></div></div>
    </div>
  `).join('');

  const sel = document.getElementById('node-region');
  if (sel && sel.children.length === 0) {
    sel.innerHTML = p.pops.map((pop) => `<option value="${pop.id}">${pop.city} (${pop.id})</option>`).join('');
  }
}

document.getElementById('refresh-overview').addEventListener('click', () => {
  loadOverview();
  toast('Metrics refreshed');
});

// ---------- Nodes ----------
async function loadNodes() {
  const data = await api('/api/nodes');
  const list = document.getElementById('nodes-list');
  if (!data.nodes.length) {
    list.innerHTML = '<div class="card muted-note">No nodes provisioned yet.</div>';
    return;
  }
  list.innerHTML = data.nodes.map((n) => `
    <div class="row-item">
      <div class="row-meta">
        <strong>${esc(n.name)} <small style="color:#6ee7b7;font-weight:500;">· ${esc(n.status)}</small></strong>
        <span>${esc(n.region)} • ${esc(n.transport)} • Peer: ${esc(n.peerId)}</span>
      </div>
      <div>
        ${n.userId === 'system'
          ? '<span class="plan-pill">Managed PoP</span>'
          : `<button class="btn-danger" data-del-node="${n.id}">Terminate</button>`}
      </div>
    </div>
  `).join('');

  list.querySelectorAll('[data-del-node]').forEach((b) => {
    b.addEventListener('click', async () => {
      await api(`/api/nodes/${b.dataset.delNode}`, { method: 'DELETE' });
      toast('Node terminated');
      loadNodes();
      loadOverview();
    });
  });
}

document.getElementById('node-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!currentUser) return openAuthModal('register');
  try {
    await api('/api/nodes', {
      method: 'POST',
      body: JSON.stringify({
        name: document.getElementById('node-name').value,
        region: document.getElementById('node-region').value,
        transport: document.getElementById('node-transport').value,
      }),
    });
    e.target.reset();
    toast('Edge node provisioned');
    loadNodes();
    loadOverview();
  } catch (err) {
    toast(err.message);
  }
});

// ---------- ACL Capability Tokens ----------
async function loadAclTokens() {
  const list = document.getElementById('acl-list');
  if (!currentUser) {
    list.innerHTML = '<div class="card muted-note">Sign in to issue signed zero-trust ACL capability tokens.</div>';
    return;
  }
  const data = await api('/api/acl/tokens');
  if (!data.tokens.length) {
    list.innerHTML = '<div class="card muted-note">No active ACL tokens yet. Issue one above.</div>';
    return;
  }
  list.innerHTML = data.tokens.map((t) => `
    <div class="row-item">
      <div class="row-meta">
        <strong>${esc(t.namespace)} <small style="color:#93c5fd;font-weight:500;">· peer ${esc(t.peerId)}</small></strong>
        <span>${esc(t.preview)} • Expires ${new Date(t.expiresAt).toLocaleString()}</span>
      </div>
      <button class="btn-danger" data-del-acl="${esc(t.id)}">Revoke</button>
    </div>
  `).join('');
  list.querySelectorAll('[data-del-acl]').forEach((b) => {
    b.addEventListener('click', async () => {
      await api(`/api/acl/tokens/${b.dataset.delAcl}`, { method: 'DELETE' });
      toast('ACL token revoked');
      loadAclTokens();
    });
  });
}

document.getElementById('acl-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!currentUser) return openAuthModal('register');
  try {
    const data = await api('/api/acl/tokens', {
      method: 'POST',
      body: JSON.stringify({
        namespace: document.getElementById('acl-ns').value,
        peerId: document.getElementById('acl-peer').value,
        ttlHours: Number(document.getElementById('acl-ttl').value) || 24,
      }),
    });
    document.getElementById('new-acl-val').textContent = data.token;
    document.getElementById('new-acl-box').classList.remove('hidden');
    toast('Capability token issued');
    loadAclTokens();
  } catch (err) {
    toast(err.message);
  }
});

document.getElementById('copy-acl-btn').addEventListener('click', async () => {
  await navigator.clipboard.writeText(document.getElementById('new-acl-val').textContent).catch(() => {});
  toast('Capability token copied');
});

// ---------- Webhooks ----------
async function loadWebhooks() {
  const list = document.getElementById('wh-list');
  if (!currentUser) {
    list.innerHTML = '<div class="card muted-note">Sign in to register HTTPS event bridge webhooks.</div>';
    return;
  }
  const data = await api('/api/webhooks');
  if (!data.webhooks.length) {
    list.innerHTML = '<div class="card muted-note">No webhooks registered yet.</div>';
    return;
  }
  list.innerHTML = data.webhooks.map((w) => `
    <div class="row-item">
      <div class="row-meta">
        <strong>${esc(w.url)}</strong>
        <span>Channel: ${esc(w.channel)} • Status: ${esc(w.status)} • Deliveries: ${w.deliveries}</span>
      </div>
      <button class="btn-danger" data-del-wh="${esc(w.id)}">Remove</button>
    </div>
  `).join('');
  list.querySelectorAll('[data-del-wh]').forEach((b) => {
    b.addEventListener('click', async () => {
      await api(`/api/webhooks/${b.dataset.delWh}`, { method: 'DELETE' });
      toast('Webhook removed');
      loadWebhooks();
    });
  });
}

document.getElementById('wh-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!currentUser) return openAuthModal('register');
  try {
    const data = await api('/api/webhooks', {
      method: 'POST',
      body: JSON.stringify({
        url: document.getElementById('wh-url').value,
        channel: document.getElementById('wh-channel').value,
      }),
    });
    document.getElementById('new-wh-val').textContent = data.signingSecret;
    document.getElementById('new-wh-box').classList.remove('hidden');
    e.target.reset();
    toast('Webhook registered');
    loadWebhooks();
  } catch (err) {
    toast(err.message);
  }
});

document.getElementById('copy-wh-btn').addEventListener('click', async () => {
  await navigator.clipboard.writeText(document.getElementById('new-wh-val').textContent).catch(() => {});
  toast('Signing secret copied');
});

// ---------- API Keys ----------
async function loadKeys() {
  const list = document.getElementById('keys-list');
  if (!currentUser) {
    list.innerHTML = '<div class="card muted-note">Sign in to create and manage MeshX API keys.</div>';
    return;
  }
  const data = await api('/api/keys');
  if (!data.keys.length) {
    list.innerHTML = '<div class="card muted-note">No active API keys yet. Create your first key above.</div>';
    return;
  }
  list.innerHTML = data.keys.map((k) => `
    <div class="row-item">
      <div class="row-meta">
        <strong>${esc(k.label)}</strong>
        <span>${esc(k.prefix)} • Scopes: ${esc(k.scopes.join(', '))}</span>
      </div>
      <button class="btn-danger" data-del-key="${k.id}">Revoke</button>
    </div>
  `).join('');

  list.querySelectorAll('[data-del-key]').forEach((b) => {
    b.addEventListener('click', async () => {
      await api(`/api/keys/${b.dataset.delKey}`, { method: 'DELETE' });
      toast('API key revoked');
      loadKeys();
    });
  });
}

document.getElementById('key-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!currentUser) return openAuthModal('register');
  try {
    const data = await api('/api/keys', {
      method: 'POST',
      body: JSON.stringify({ label: document.getElementById('key-label').value }),
    });
    document.getElementById('new-secret-val').textContent = data.secret;
    document.getElementById('new-secret-box').classList.remove('hidden');
    e.target.reset();
    toast('API key generated');
    loadKeys();
  } catch (err) {
    toast(err.message);
  }
});

document.getElementById('copy-secret-btn').addEventListener('click', async () => {
  const val = document.getElementById('new-secret-val').textContent;
  await navigator.clipboard.writeText(val).catch(() => {});
  toast('Secret key copied');
});

// ---------- Live SSE PubSub ----------
const pubsubFeed = document.getElementById('pubsub-feed');
const sseBadge = document.getElementById('sse-badge');

function appendMessage(msg) {
  const div = document.createElement('div');
  div.className = 'stream-entry';
  const body = typeof msg.payload === 'string' ? msg.payload : JSON.stringify(msg.payload);
  div.innerHTML = `<div class="st-meta">${esc(msg.topic)} · ${esc(msg.sender)} · ${new Date(msg.timestamp).toLocaleTimeString()}</div><div>${esc(body)}</div>`;
  pubsubFeed.prepend(div);
}

function connectSSE() {
  const es = new EventSource('/api/pubsub/stream');
  es.onopen = () => { sseBadge.innerHTML = '<i></i> Connected'; };
  es.onerror = () => { sseBadge.innerHTML = '<i></i> Reconnecting'; };
  es.onmessage = (ev) => {
    try {
      const data = JSON.parse(ev.data);
      if (data.type === 'welcome') {
        pubsubFeed.innerHTML = '';
        (data.recent || []).slice().reverse().forEach(appendMessage);
        if ((data.recent || []).length === 0) {
          pubsubFeed.innerHTML = '<div class="muted-note">Subscribed to live MeshX events. Publish a message above!</div>';
        }
      } else {
        appendMessage(data);
      }
    } catch {}
  };
}

document.getElementById('pub-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/api/pubsub/publish', {
      method: 'POST',
      body: JSON.stringify({
        topic: document.getElementById('pub-topic').value,
        payload: { text: document.getElementById('pub-msg').value },
      }),
    });
    document.getElementById('pub-msg').value = '';
    toast('Published to MeshX PubSub');
    loadOverview();
  } catch (err) {
    toast(err.message);
  }
});

// ---------- Billing Plans ----------
async function loadPlans() {
  const data = await api('/api/billing/plans');
  const grid = document.getElementById('plans-grid');
  grid.innerHTML = data.plans.map((pl) => {
    const isCur = currentUser && currentUser.plan === pl.id;
    return `
      <div class="plan-card ${isCur ? 'current' : ''}">
        <h3>${pl.name}</h3>
        <div class="price">$${pl.priceMonthly}<small style="font-size:14px;color:#9898a1;">/mo</small></div>
        <ul>
          <li>Up to ${pl.maxNodes} edge nodes</li>
          <li>Up to ${pl.maxKeys} API keys</li>
          <li>${pl.sla}</li>
          ${pl.features.map((f) => `<li>${f}</li>`).join('')}
        </ul>
        <button class="${isCur ? 'btn-outline' : 'btn-solid'} full" data-plan="${pl.id}">
          ${isCur ? 'Current Plan' : 'Select Plan (Sandbox)'}
        </button>
      </div>
    `;
  }).join('');

  grid.querySelectorAll('[data-plan]').forEach((b) => {
    b.addEventListener('click', async () => {
      if (!currentUser) return openAuthModal('register');
      try {
        const res = await api('/api/billing/checkout', {
          method: 'POST',
          body: JSON.stringify({ planId: b.dataset.plan }),
        });
        currentUser = res.user;
        updateAuthUI();
        toast(res.message);
        loadPlans();
      } catch (err) {
        toast(err.message);
      }
    });
  });
}

// ---------- SDK Downloads ----------
async function loadSdk() {
  const data = await api('/api/sdk/manifest');
  document.getElementById('sdk-install').textContent = data.installCmd;
  document.getElementById('sdk-files').innerHTML = data.files.map((f) => `
    <div class="row-item">
      <div class="row-meta">
        <strong>${f.path}</strong>
        <span>${f.size.toLocaleString()} bytes • Go ${data.goVersion}</span>
      </div>
      <a class="btn-outline" href="${f.url}" target="_blank" rel="noopener">Open</a>
    </div>
  `).join('');
}

document.getElementById('copy-install-btn').addEventListener('click', async () => {
  await navigator.clipboard.writeText(document.getElementById('sdk-install').textContent).catch(() => {});
  toast('Install command copied');
});

// Boot
checkSession().then(() => {
  loadOverview();
  connectSSE();
});
setInterval(loadOverview, 12_000);
