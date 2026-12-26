// ---------- 1. Interactive 3D Orbital Mesh (Hero) ----------
(function initOrbCanvas() {
  const canvas = document.getElementById('orb-canvas');
  if (!canvas) return;
  const hero = canvas.parentElement;
  const ctx = canvas.getContext('2d');
  let w = 0;
  let h = 0;
  let dpr = 1;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = canvas.width = canvas.offsetWidth * dpr;
    h = canvas.height = canvas.offsetHeight * dpr;
  }
  resize();
  window.addEventListener('resize', resize);

  // Mouse state (smoothed inertia)
  const mouse = {
    x: 0,
    y: 0,
    tx: 0,
    ty: 0,
    nx: 0,
    ny: 0,
    tnx: 0,
    tny: 0,
    active: false,
  };
  let ripple = null; // { x, y, r, alpha }

  hero.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.tx = (e.clientX - r.left) * dpr;
    mouse.ty = (e.clientY - r.top) * dpr;
    mouse.tnx = ((e.clientX - r.left) / r.width) * 2 - 1;
    mouse.tny = ((e.clientY - r.top) / r.height) * 2 - 1;
    if (!mouse.active) {
      mouse.x = mouse.tx;
      mouse.y = mouse.ty;
      mouse.active = true;
    }
  });

  hero.addEventListener('pointerleave', () => {
    mouse.active = false;
    mouse.tnx = 0;
    mouse.tny = 0;
  });

  hero.addEventListener('pointerdown', (e) => {
    if (e.target.closest('a, button')) return;
    const r = canvas.getBoundingClientRect();
    ripple = {
      x: (e.clientX - r.left) * dpr,
      y: (e.clientY - r.top) * dpr,
      r: 0,
      alpha: 0.75,
    };
  });

  // Fibonacci sphere points rotating gently in 3D space
  const N = 72;
  const pts = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N; i++) {
    const y = 1 - (i / (N - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const theta = golden * i;
    pts.push({ x: Math.cos(theta) * r, y, z: Math.sin(theta) * r });
  }

  let angle = 0;
  function frame() {
    ctx.clearRect(0, 0, w, h);

    // Smooth inertia follow
    mouse.x += (mouse.tx - mouse.x) * 0.1;
    mouse.y += (mouse.ty - mouse.y) * 0.1;
    mouse.nx += (mouse.tnx - mouse.nx) * 0.06;
    mouse.ny += (mouse.tny - mouse.ny) * 0.06;

    const cx = w / 2 + mouse.nx * w * 0.032;
    const cy = h / 2 + mouse.ny * h * 0.032;
    const radius = Math.min(w, h) * 0.39;

    // Subtle radial spotlight centered near orb + slight shift toward cursor
    const spotX = mouse.active ? cx * 0.55 + mouse.x * 0.45 : cx;
    const spotY = mouse.active ? cy * 0.55 + mouse.y * 0.45 : cy;
    const g = ctx.createRadialGradient(spotX, spotY, radius * 0.08, cx, cy, radius * 1.5);
    g.addColorStop(0, mouse.active ? 'rgba(255, 255, 255, 0.11)' : 'rgba(255, 255, 255, 0.08)');
    g.addColorStop(0.5, 'rgba(41, 151, 255, 0.048)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Combine gentle auto-rotation with interactive cursor tilt
    const yaw = angle + mouse.nx * 0.55;
    const pitch = 0.3 + mouse.ny * 0.42;
    const cosA = Math.cos(yaw);
    const sinA = Math.sin(yaw);
    const cosT = Math.cos(pitch);
    const sinT = Math.sin(pitch);

    const interactR = radius * 0.58;
    const proj = pts.map((p) => {
      const rx = p.x * cosA - p.z * sinA;
      const rz0 = p.x * sinA + p.z * cosA;
      const ry = p.y * cosT - rz0 * sinT;
      const rz = p.y * sinT + rz0 * cosT;
      const scale = 2.6 / (3.4 - rz);
      let px = cx + rx * radius * scale;
      let py = cy + ry * radius * scale;
      let boost = 0;

      // Subtle magnetic pull toward cursor
      if (mouse.active) {
        const dx = mouse.x - px;
        const dy = mouse.y - py;
        const dm = Math.hypot(dx, dy);
        if (dm < interactR && dm > 1) {
          const pull = (1 - dm / interactR);
          px += dx * pull * 0.18;
          py += dy * pull * 0.18;
          boost = pull;
        }
      }

      // Click ripple wave displacement
      if (ripple) {
        const rdx = px - ripple.x;
        const rdy = py - ripple.y;
        const rd = Math.hypot(rdx, rdy);
        const waveDist = Math.abs(rd - ripple.r);
        if (waveDist < 70 * dpr && rd > 1) {
          const wave = (1 - waveDist / (70 * dpr)) * ripple.alpha;
          px += (rdx / rd) * wave * 24 * dpr;
          py += (rdy / rd) * wave * 24 * dpr;
          boost = Math.max(boost, wave);
        }
      }

      return { x: px, y: py, z: rz, boost };
    });

    // Hairline geodesic links (brighten near cursor/ripple)
    for (let i = 0; i < proj.length; i++) {
      for (let j = i + 1; j < proj.length; j++) {
        const d = Math.hypot(proj[i].x - proj[j].x, proj[i].y - proj[j].y);
        if (d < radius * 0.6) {
          const depth = (proj[i].z + proj[j].z + 2) / 4;
          const b = Math.max(proj[i].boost, proj[j].boost);
          const alpha = (1 - d / (radius * 0.6)) * (0.04 + depth * 0.14 + b * 0.34);
          ctx.strokeStyle = b > 0.15
            ? `rgba(125, 211, 252, ${alpha})`
            : `rgba(255, 255, 255, ${alpha})`;
          ctx.lineWidth = (b > 0.2 ? 1.35 : 0.95) * dpr;
          ctx.beginPath();
          ctx.moveTo(proj[i].x, proj[i].y);
          ctx.lineTo(proj[j].x, proj[j].y);
          ctx.stroke();
        }
      }
    }

    // Whisper-thin cursor tether lines to nearest nodes
    if (mouse.active) {
      proj.forEach((p) => {
        const dm = Math.hypot(mouse.x - p.x, mouse.y - p.y);
        if (dm < interactR * 0.85) {
          const alpha = (1 - dm / (interactR * 0.85)) * 0.38;
          ctx.strokeStyle = `rgba(41, 151, 255, ${alpha})`;
          ctx.lineWidth = 1.1 * dpr;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(mouse.x, mouse.y);
          ctx.stroke();
        }
      });
    }

    // Expanding click ripple ring
    if (ripple) {
      ctx.strokeStyle = `rgba(125, 211, 252, ${ripple.alpha * 0.45})`;
      ctx.lineWidth = 1.5 * dpr;
      ctx.beginPath();
      ctx.arc(ripple.x, ripple.y, ripple.r, 0, Math.PI * 2);
      ctx.stroke();
      ripple.r += 9 * dpr;
      ripple.alpha *= 0.95;
      if (ripple.alpha < 0.02) ripple = null;
    }

    // Crisp node dots
    proj.forEach((p) => {
      const depth = (p.z + 1) / 2;
      const rDot = (1.2 + depth * 1.9 + p.boost * 2.2) * dpr;
      ctx.fillStyle = p.boost > 0.2
        ? `rgba(186, 230, 253, ${0.4 + p.boost * 0.6})`
        : `rgba(255, 255, 255, ${0.14 + depth * 0.55})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, rDot, 0, Math.PI * 2);
      ctx.fill();
    });

    angle += 0.0024;
    requestAnimationFrame(frame);
  }
  frame();
})();

// ---------- 2. Apple-style Scroll Reveal ----------
const observer = new IntersectionObserver(
  (entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) {
        e.target.classList.add('visible');
        observer.unobserve(e.target);
      }
    });
  },
  { threshold: 0.14 }
);
document.querySelectorAll('.reveal').forEach((el) => observer.observe(el));

// ---------- 3. Segmented Architecture Explorer (Balanced Tech + Clarity) ----------
const LAYERS = {
  transport: {
    proto: 'QUIC v1 · WebTransport · WebSockets · TCP',
    title: 'Fast, Direct Transports',
    desc: 'Connect apps, servers, and browsers directly over modern UDP and TCP protocols—with fast 0-RTT reconnects even across flaky Wi-Fi or mobile networks.',
    points: ['0-RTT Resumption', 'Browser Native', 'IPv4 / IPv6'],
    code: `cfg := meshx.DefaultConfig("acme/sensors")
cfg.ListenPort = 4001
cfg.EnableWebTransport = true

fabric, err := meshx.Open(ctx, cfg)`,
  },
  security: {
    proto: 'Noise XX · TLS 1.3 · Signed ACL Tokens',
    title: 'Zero-Trust Peer Security',
    desc: 'Every peer is authenticated by its cryptographic Peer ID and encrypted end-to-end by default. Expiring capability tokens control who can join each namespace.',
    points: ['Ed25519 Peer IDs', 'End-to-End Encrypted', 'Expiring ACL Tokens'],
    code: `tok, err := identity.IssueToken(secret, identity.Claims{
    Namespace: "acme/*",
    PeerID:    fabric.ID().String(),
    Scopes:    []string{"join", "publish", "subscribe"},
}, 24*time.Hour)`,
  },
  mux: {
    proto: 'Yamux · Native QUIC Streams · Metering',
    title: 'Parallel Stream Multiplexing',
    desc: 'Run thousands of concurrent streams over a single encrypted peer-to-peer connection without blocking—paired with live bandwidth and message metering.',
    points: ['No Head-of-Line Blocking', 'Live Usage Meter', 'Low Overhead'],
    code: `fabric.Meter().RecordPublish(len(payload))
snap := fabric.Meter().Snapshot()
fmt.Printf("%s: %d msgs / %d bytes\\n",
    snap.Namespace, snap.MessagesPublished, snap.BytesOut)`,
  },
  routing: {
    proto: 'Kademlia DHT · AutoNAT · Geo-Fence Policy',
    title: 'Peer Discovery & Smart Routing',
    desc: 'Peers locate each other automatically across the globe via a distributed Kademlia DHT, while regional routing policies keep traffic inside approved regions.',
    points: ['Auto-Discovery', 'Regional Geo-Fencing', 'Lowest-RTT Routing'],
    code: `router, _ := overlay.NewRouter(ctx, fabric, overlay.Policy{
    AllowedRegions: []string{"ap-south-1", "eu-central-1"},
    MaxLatencyMS:   40,
})
best, _ := router.SelectBestPoP(pops)`,
  },
  pubsub: {
    proto: 'GossipSub v1.1 · Offline Mailbox',
    title: 'Scalable Group Messaging',
    desc: 'Broadcast real-time updates to thousands of peers with built-in spam scoring. A store-and-forward mailbox holds missed messages when a peer drops offline.',
    points: ['Real-Time Fanout', 'Offline Mailbox', 'Peer Scoring'],
    code: `ch, _ := channels.OpenChannel(ctx, fabric, "events")
_ = ch.Publish(ctx, []byte("sensor-online"))
buffered := ch.Mailbox().Drain()`,
  },
};

const lsProto = document.getElementById('ls-proto');
const lsTitle = document.getElementById('ls-title');
const lsDesc = document.getElementById('ls-desc');
const lsPoints = document.getElementById('ls-points');
const lsCode = document.getElementById('ls-code');

function showLayer(key, animate = false) {
  const d = LAYERS[key];
  const apply = () => {
    lsProto.textContent = d.proto;
    lsTitle.textContent = d.title;
    lsDesc.textContent = d.desc;
    lsPoints.innerHTML = d.points.map((p) => `<span>${p}</span>`).join('');
    lsCode.textContent = d.code;
  };
  if (!animate) {
    apply();
    return;
  }
  const stage = document.getElementById('layer-stage');
  stage.classList.add('stage-swap', 'is-swapping');
  setTimeout(() => {
    apply();
    stage.classList.remove('is-swapping');
  }, 190);
}
showLayer('transport', false);

const segIndicator = document.getElementById('seg-indicator');
function moveSegIndicator(btn) {
  if (!segIndicator || !btn) return;
  segIndicator.style.width = `${btn.offsetWidth}px`;
  segIndicator.style.transform = `translateX(${btn.offsetLeft}px)`;
}
requestAnimationFrame(() => moveSegIndicator(document.querySelector('.seg-btn.active')));
window.addEventListener('resize', () => moveSegIndicator(document.querySelector('.seg-btn.active')));

document.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    moveSegIndicator(btn);
    showLayer(btn.dataset.layer, true);
  });
});

// ---------- 4. Studio Go SDK Tabs ----------
const SAMPLES = {
  fabric: `package main

import (
    "context"
    "fmt"
    "github.com/cotullaa/meshx/sdk"
)

func main() {
    cfg := meshx.DefaultConfig("acme/sensors")
    fabric, err := meshx.Open(context.Background(), cfg)
    if err != nil {
        panic(err)
    }
    defer fabric.Close()

    fmt.Println("Fabric ID:", fabric.ID())
    fmt.Println("Namespace:", fabric.Namespace())
}`,
  acl: `tok, err := identity.IssueToken(secret, identity.Claims{
    Namespace: "acme/*",
    PeerID:    fabric.ID().String(),
    Scopes:    []string{"join", "publish", "subscribe"},
}, 24*time.Hour)

allowed := identity.AuthorizeNamespace(
    secret, tok, "acme/telemetry", fabric.ID().String(),
)`,
  channel: `ch, err := channels.OpenChannel(ctx, fabric, "events")
if err != nil {
    return err
}
_ = ch.Publish(ctx, []byte("node-ready"))

// Drain buffered messages for offline peer catch-up
missed := ch.Mailbox().Drain()`,
  policy: `client := cloud.NewClient("https://meshxapi.netlify.app", apiKey)
pops, _ := client.ListPoPs(ctx)

router, _ := overlay.NewRouter(ctx, fabric, overlay.Policy{
    AllowedRegions: []string{"ap-south-1", "ap-south-2"},
    MaxLatencyMS:   25,
})
best, _ := router.SelectBestPoP(pops)`,
};

const codeEl = document.getElementById('code-content');
const copyBtn = document.getElementById('copy-btn');
const sdkIndicator = document.getElementById('sdk-indicator');
let activeTab = 'fabric';
codeEl.textContent = SAMPLES[activeTab];
codeEl.classList.add('stage-swap');

function moveSdkIndicator(btn) {
  if (!sdkIndicator || !btn) return;
  sdkIndicator.style.width = `${btn.offsetWidth}px`;
  sdkIndicator.style.transform = `translateX(${btn.offsetLeft}px)`;
}
requestAnimationFrame(() => moveSdkIndicator(document.querySelector('.sdk-tab.active')));
window.addEventListener('resize', () => moveSdkIndicator(document.querySelector('.sdk-tab.active')));

document.querySelectorAll('.sdk-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.sdk-tab').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    moveSdkIndicator(btn);
    activeTab = btn.dataset.tab;
    codeEl.classList.add('is-swapping');
    setTimeout(() => {
      codeEl.textContent = SAMPLES[activeTab];
      codeEl.classList.remove('is-swapping');
    }, 170);
  });
});

copyBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(SAMPLES[activeTab]);
    copyBtn.textContent = 'Copied';
    setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1500);
  } catch {
    copyBtn.textContent = 'Copied';
  }
});

// ---------- 5. Live API-Backed Handshake Trace ----------
const runBtn = document.getElementById('run-sim-btn');
const simLog = document.getElementById('sim-log');
const simRtt = document.getElementById('sim-rtt');
const traceRegion = document.getElementById('trace-region');
let running = false;

const TRACE = [
  ['info', '0.0ms   Resolve /dnsaddr/relay.meshx.net'],
  ['info', '6.1ms   Dial UDP/443 QUIC v1 (0-RTT)'],
  ['ok',   '11.8ms  Session established · ALPN meshx/1.0'],
  ['info', '14.5ms  Noise XX peer handshake'],
  ['ok',   '19.1ms  Authenticated · 12D3KooW...MeshX'],
  ['warn', '24.6ms  DCUtR direct UDP hole punch'],
  ['ok',   '31.2ms  Direct P2P active · Yamux ready'],
];

runBtn.addEventListener('click', async () => {
  if (running) return;
  running = true;
  simLog.innerHTML = '';
  simRtt.textContent = 'Tracing...';
  runBtn.textContent = 'Running...';

  let traceSteps = TRACE;
  let finalRtt = (12.4 + Math.random() * 4.2).toFixed(1);

  try {
    const res = await fetch('/api/trace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ region: traceRegion ? traceRegion.value : 'ap-south-1' }),
    });
    if (res.ok) {
      const data = await res.json();
      finalRtt = data.rttMs.toFixed(1);
      traceSteps = data.steps.map((s) => [s.level, `${String(s.ms.toFixed(1)).padEnd(6, ' ')}ms  ${s.text}`]);
      refreshLiveMetrics();
    }
  } catch {
    // fallback to local trace array
  }

  traceSteps.forEach(([cls, text], i) => {
    setTimeout(() => {
      const div = document.createElement('div');
      div.className = `st-line ${cls}`;
      div.textContent = text;
      simLog.appendChild(div);
      if (i === traceSteps.length - 1) {
        simRtt.textContent = `RTT ${finalRtt} ms`;
        runBtn.textContent = 'Run test';
        running = false;
      }
    }, i * 260);
  });
});

// Live telemetry sync from /api/metrics
async function refreshLiveMetrics() {
  try {
    const res = await fetch('/api/metrics');
    if (!res.ok) return;
    const m = await res.json();
    const popsEl = document.getElementById('metric-pops');
    const latEl = document.getElementById('metric-lat');
    const nodesEl = document.getElementById('metric-nodes');
    if (popsEl) popsEl.textContent = String(m.popsOnline);
    if (latEl) latEl.textContent = `${m.avgLatencyMs}ms`;
    if (nodesEl) nodesEl.textContent = String(m.activeNodes);
  } catch {
    // keep static defaults if offline
  }
}
refreshLiveMetrics();
setInterval(refreshLiveMetrics, 10_000);

// Enterprise Contact Modal wired to POST /api/contact
const contactModal = document.getElementById('contact-modal');
const openContactBtn = document.getElementById('open-contact-btn');
const closeContactBtn = document.getElementById('close-contact-btn');
const contactForm = document.getElementById('contact-form');
const ctStatus = document.getElementById('ct-status');

if (openContactBtn && contactModal) {
  openContactBtn.addEventListener('click', () => {
    ctStatus.textContent = '';
    ctStatus.className = 'modal-status';
    contactModal.classList.remove('hidden');
  });
  closeContactBtn.addEventListener('click', () => contactModal.classList.add('hidden'));
  contactModal.addEventListener('click', (e) => {
    if (e.target === contactModal) contactModal.classList.add('hidden');
  });
  contactForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    ctStatus.className = 'modal-status';
    ctStatus.textContent = 'Sending...';
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: document.getElementById('ct-name').value,
          email: document.getElementById('ct-email').value,
          company: document.getElementById('ct-company').value,
          message: document.getElementById('ct-message').value,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Request failed');
      ctStatus.textContent = `✓ ${data.message}`;
      contactForm.reset();
    } catch (err) {
      ctStatus.className = 'modal-status err';
      ctStatus.textContent = err.message;
    }
  });
}

// ---------- 6. Top Scroll Progress Hairline ----------
const scrollProgress = document.getElementById('scroll-progress');
window.addEventListener(
  'scroll',
  () => {
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, window.scrollY / maxScroll)) : 0;
    if (scrollProgress) {
      scrollProgress.style.transform = `scaleX(${ratio})`;
    }
  },
  { passive: true }
);

// ---------- 7. Animated Count-Up for Spec Strip ----------
const countObserver = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      const el = entry.target;
      const target = parseFloat(el.dataset.count);
      const decimals = parseInt(el.dataset.decimals || '0', 10);
      const suffix = el.dataset.suffix || '';
      const duration = 1200;
      const startTime = performance.now();

      function tick(now) {
        const t = Math.min(1, (now - startTime) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        const val = target * eased;
        el.textContent = `${val.toFixed(decimals)}${suffix}`;
        if (t < 1) requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
      countObserver.unobserve(el);
    });
  },
  { threshold: 0.45 }
);
document.querySelectorAll('[data-count]').forEach((el) => countObserver.observe(el));

// ---------- 8. Cursor-Tracking Spotlight Glow on Cards ----------
document.querySelectorAll('.duo-tile, .edition-card, .layer-stage').forEach((card) => {
  card.addEventListener('pointermove', (e) => {
    const r = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${e.clientX - r.left}px`);
    card.style.setProperty('--my', `${e.clientY - r.top}px`);
  });
});

// ---------- 9. Fancy Scroll-Linked Parallax & 3D Card Tilt ----------
(function initParallax() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const hero = document.querySelector('.hero');
  const orb = document.getElementById('orb-canvas');
  const heroInner = document.querySelector('.hero-inner');
  const natImg = document.querySelector('.tile-photo img');
  const vaultSvg = document.querySelector('.viz-svg');
  const backboneSvg = document.querySelector('.backbone-svg');
  const glowA = document.querySelector('.glow-a');
  const glowB = document.querySelector('.glow-b');
  const depthCards = Array.from(document.querySelectorAll('.studio-terminal, .sdk-frame, .matrix-wrap'));

  let ticking = false;
  function updateParallax() {
    ticking = false;
    const vh = window.innerHeight || 800;
    const sy = window.scrollY || 0;

    // 1. Hero layered depth drift
    if (hero && sy < vh * 1.4) {
      const p = Math.min(1, Math.max(0, sy / vh));
      if (orb) {
        orb.style.transform = `translate3d(0, ${sy * 0.34}px, 0) scale(${1 + p * 0.09})`;
        orb.style.opacity = String(Math.max(0.18, 1 - p * 0.85));
      }
      if (heroInner) {
        heroInner.style.transform = `translate3d(0, ${sy * 0.16}px, 0)`;
        heroInner.style.opacity = String(Math.max(0, 1 - p * 1.15));
      }
    }

    // Helper: signed progress [-1..1] around viewport center
    const centerProgress = (el) => {
      const r = el.getBoundingClientRect();
      return Math.max(-1, Math.min(1, (r.top + r.height / 2 - vh / 2) / vh));
    };

    // 2. Media & SVG interior parallax
    if (natImg) {
      const cp = centerProgress(natImg.parentElement);
      natImg.style.transform = `translate3d(0, ${cp * -26}px, 0) scale(1.15)`;
    }
    if (vaultSvg) {
      const cp = centerProgress(vaultSvg.parentElement);
      vaultSvg.style.transform = `translate3d(0, ${cp * 20}px, 0) scale(${1.02 - Math.abs(cp) * 0.04})`;
    }
    if (backboneSvg) {
      const cp = centerProgress(backboneSvg.parentElement);
      backboneSvg.style.transform = `translate3d(${cp * -22}px, ${cp * 18}px, 0) scale(1.06)`;
    }

    // 3. Ambient glow counter-drift
    if (glowA) {
      const cp = centerProgress(glowA.parentElement);
      glowA.style.transform = `translate3d(${cp * 24}px, ${cp * -38}px, 0)`;
    }
    if (glowB) {
      const cp = centerProgress(glowB.parentElement);
      glowB.style.transform = `translate3d(${cp * -24}px, ${cp * 38}px, 0)`;
    }

    // 4. Subtle float parallax on showcase frames
    depthCards.forEach((el, idx) => {
      const cp = centerProgress(el);
      const dir = idx % 2 === 0 ? 1 : -1;
      el.style.transform = `translate3d(0, ${cp * 18 * dir}px, 0)`;
    });
  }

  window.addEventListener(
    'scroll',
    () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(updateParallax);
      }
    },
    { passive: true }
  );
  updateParallax();

  // 5. Subtle 3D perspective tilt on glass cards
  document.querySelectorAll('.duo-tile, .edition-card, .layer-stage').forEach((card) => {
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width - 0.5;
      const ny = (e.clientY - r.top) / r.height - 0.5;
      card.style.transform = `perspective(900px) rotateX(${(-ny * 5).toFixed(2)}deg) rotateY(${(nx * 5).toFixed(2)}deg) translateY(-5px)`;
    });
    card.addEventListener('pointerleave', () => {
      card.style.transform = '';
    });
  });
})();

// ---------- 10. Interactive Demo PubSub Form ----------
const demoPubForm = document.getElementById('demo-pub-form');
const demoPubInput = document.getElementById('demo-pub-input');
const demoPubStatus = document.getElementById('demo-pub-status');

if (demoPubForm) {
  demoPubForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = demoPubInput.value.trim();
    if (!text) return;
    demoPubStatus.textContent = 'Publishing...';
    try {
      const res = await fetch('/api/pubsub/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: 'meshx/public/events', payload: { text } }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      demoPubStatus.textContent = `✓ Sent to meshx/public/events (${data.message?.id || 'ok'})`;
      demoPubInput.value = '';
    } catch (err) {
      demoPubStatus.textContent = err.message || 'Publish failed';
    }
  });
}
