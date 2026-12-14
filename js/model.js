// Architectural model in the header, drawn on a plain 2D canvas.
// Axonometric projection; storeys are painted bottom to top, so no 3D library is needed.
(() => {
  const canvas = document.getElementById('model');
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Each storey is [fromX, toX] in bays; every storey is 3 bays deep.
  const FLOORS = [[0, 5], [0, 5], [0, 4], [0, 3], [0, 3]];
  const DEPTH = 3, H = 0.82, SLAB = 0.1, CX = 2.5, CZ = 1.5;
  const TREES = [[-1.1, 3.9, 0.95], [0.7, 4.3, 0.75], [4.6, 4.2, 0.9], [6.3, 3.4, 1.05], [6.4, 0.5, 0.8], [-1.2, -0.7, 0.85], [2.6, -1.2, 0.8]];
  const CRANE = [-1.2, 1.4], MAST = FLOORS.length * H + 1.3;

  // What each research interest does to the model.
  const REST = { gap: 0, out: 0, panel: 1, frame: 1, net: 0, sun: 0, crane: 0, reuse: 0 };
  const MODES = {
    rest: REST,
    digital: { ...REST, crane: 1 },
    circular: { ...REST, gap: 0.5, out: 0.42, reuse: 1 },
    performance: { ...REST, sun: 1 },
    ai: { ...REST, panel: 0.13, frame: 0.3, net: 1 }
  };
  const p = { ...REST };
  let mode = 'rest', since = 0, noon = 0.95, yaw = 0.62, pitch = 0.5;
  let w = 0, h = 0, scale = 1, oy = 0, last = 0, raf = 0, seen = true, drag = null;

  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ease = t => 1 - Math.pow(1 - clamp(t), 3);
  const hash = (a, b, c) => { const v = Math.sin(a * 12.9 + b * 78.2 + c * 37.7) * 43758.5; return v - Math.floor(v); };
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const rgb = c => `rgb(${c.map(Math.round).join(',')})`;
  const SHADE = [133, 168, 156], LIT = [255, 255, 255], HOT = [255, 122, 26], GLASS = [42, 92, 79], WARM = [255, 238, 222];

  // Panels, columns and sensor nodes, worked out once.
  const panels = [], nodes = [], links = [];
  FLOORS.forEach(([a, b], f) => {
    for (let x = a; x < b; x++) {
      panels.push({ f, x: x + 0.5, z: 0, nx: 0, nz: -1 }, { f, x: x + 0.5, z: DEPTH, nx: 0, nz: 1 });
      for (let z = 0; z < DEPTH; z++) nodes.push({ f, x: x + 0.5, z: z + 0.5, r: hash(f, x, z) });
    }
    for (let z = 0; z < DEPTH; z++) {
      panels.push({ f, x: a, z: z + 0.5, nx: -1, nz: 0 }, { f, x: b, z: z + 0.5, nx: 1, nz: 0 });
    }
  });
  panels.forEach(q => {
    q.r = hash(q.f + 1, q.x * 2 + q.nx, q.z * 2 + q.nz);
    q.wide = q.r > 0.42;
  });
  nodes.forEach((a, i) => nodes.forEach((b, j) => {
    if (j <= i) return;
    const d = Math.abs(a.x - b.x) + Math.abs(a.z - b.z) + Math.abs(a.f - b.f);
    if (d <= 2 && hash(i, j, 3) > (d === 1 ? 0.45 : 0.86)) links.push({ a, b, r: hash(i, j, 9) });
  }));

  // World to screen. Larger depth is nearer the viewer.
  let sy, cy, sp, cp;
  const at = (x, y, z) => {
    x -= CX; z -= CZ;
    return [w / 2 + (x * cy - z * sy) * scale, oy + ((x * sy + z * cy) * sp - y * cp) * scale];
  };
  const near = (x, z) => (x - CX) * sy + (z - CZ) * cy;
  const poly = (pts, fill, stroke) => {
    ctx.beginPath();
    pts.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]));
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
  };
  const line = (a, b) => { ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); };

  // A flat box: top face plus whichever two sides face the viewer.
  function box(x0, x1, z0, z1, y, t, top, side, L) {
    const face = (nx, nz, pts) => {
      if (nx * sy + nz * cy <= 0) return;
      poly(pts, rgb(side(clamp(nx * L[0] + nz * L[2]))));
    };
    face(0, 1, [at(x0, y, z1), at(x1, y, z1), at(x1, y - t, z1), at(x0, y - t, z1)]);
    face(0, -1, [at(x0, y, z0), at(x1, y, z0), at(x1, y - t, z0), at(x0, y - t, z0)]);
    face(1, 0, [at(x1, y, z0), at(x1, y, z1), at(x1, y - t, z1), at(x1, y - t, z0)]);
    face(-1, 0, [at(x0, y, z0), at(x0, y, z1), at(x0, y - t, z1), at(x0, y - t, z0)]);
    poly([at(x0, y, z0), at(x1, y, z0), at(x1, y, z1), at(x0, y, z1)], rgb(top));
  }

  function hull(pts) {
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const half = list => {
      const o = [];
      for (const q of list) {
        while (o.length > 1) {
          const [a, b] = o.slice(-2);
          if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) > 0) break;
          o.pop();
        }
        o.push(q);
      }
      o.pop();
      return o;
    };
    return half(pts).concat(half(pts.slice().reverse()));
  }

  function panel(q, t, L, k, hot) {
    // k is how far the panel has been installed, 0 to 1.
    const base = level(q.f) + SLAB * 0.2 + (1 - k) * 0.7;
    const roam = p.reuse * (q.r < 0.3 ? 0.35 + (still ? 0 : 0.3 * Math.sin(t * 0.9 + q.r * 40)) : 0);
    const o = p.out + roam;
    const x = q.x + q.nx * o, z = q.z + q.nz * o, tx = q.nz, tz = -q.nx;
    const quad = (m, y0, y1) => [at(x - tx * m, y0, z - tz * m), at(x + tx * m, y0, z + tz * m), at(x + tx * m, y1, z + tz * m), at(x - tx * m, y1, z - tz * m)];
    const lit = clamp(q.nx * L[0] + q.nz * L[2]);
    let c = mix(SHADE, LIT, 0.15 + lit * 0.95);
    c = mix(c, mix(SHADE, mix(WARM, HOT, clamp(lit * 1.25)), clamp(lit * 4)), p.sun);
    const mark = Math.max(hot, p.reuse * (q.r < 0.3 ? 1 : 0));
    c = mix(c, mix(HOT, [214, 92, 10], 1 - lit), mark);
    ctx.globalAlpha = p.panel * clamp(k * 1.6);
    const top = base + H - SLAB;
    poly(quad(0.5, base, top), rgb(c), 'rgba(24,69,59,.3)');
    const g = rgb(mix(GLASS, [120, 170, 156], lit * 0.35));
    if (q.wide) poly(quad(0.38, base + 0.2, top - 0.1), g);
    else { poly(quad(0.17, base + 0.06, top - 0.1), g); }
    if (q.wide) { ctx.strokeStyle = rgb(c); ctx.lineWidth = scale * 0.035; line(at(x, base + 0.2, z), at(x, top - 0.1, z)); ctx.lineWidth = 1; }
    ctx.globalAlpha = 1;
  }

  const level = f => f * (H + p.gap);

  function tree([x, z, s]) {
    const a = at(x, 0, z), b = at(x, s * 0.75, z), r = s * 0.36 * scale;
    ctx.strokeStyle = '#c9dbd4'; ctx.lineWidth = Math.max(1, scale * 0.04);
    line(a, b);
    ctx.fillStyle = '#7fb09f'; ctx.beginPath(); ctx.arc(b[0], b[1], r, 0, 7); ctx.fill();
    ctx.save(); ctx.clip();
    ctx.fillStyle = '#a9cfc1'; ctx.beginPath(); ctx.arc(b[0] - r * 0.35, b[1] - r * 0.4, r * 0.95, 0, 7); ctx.fill();
    ctx.restore();
    ctx.lineWidth = 1;
  }

  function crane(t, top) {
    const [x, z] = CRANE, k = ease(p.crane), mast = MAST * k, swing = still ? 0.2 : 0.35 * Math.sin(t * 0.5);
    ctx.globalAlpha = k;
    ctx.strokeStyle = '#ff9a4d'; ctx.lineWidth = Math.max(1, scale * 0.035);
    const s = 0.12;
    line(at(x - s, 0, z), at(x - s, mast, z)); line(at(x + s, 0, z), at(x + s, mast, z));
    for (let y = 0; y < mast - 0.3; y += 0.32) line(at(x - s, y, z), at(x + s, y + 0.32, z));
    const dx = Math.cos(swing), dz = Math.sin(swing), reach = 4.6, tip = at(x + dx * reach, mast, z + dz * reach);
    const back = at(x - dx * 1.4, mast, z - dz * 1.4), peak = at(x, mast + 0.6 * k, z);
    line(back, tip); line(peak, tip); line(peak, back); line(at(x, mast, z), peak);
    ctx.fillStyle = '#ffb27a'; ctx.fillRect(back[0] - scale * 0.16, back[1], scale * 0.32, scale * 0.26);
    const r = 3.3 + (still ? 0 : 0.7 * Math.sin(t * 0.7)), hx = x + dx * r, hz = z + dz * r, hy = Math.min(mast - 0.35, top + 0.55);
    line(at(hx, mast, hz), at(hx, hy, hz));
    poly([at(hx - 0.4, hy, hz), at(hx + 0.4, hy, hz), at(hx + 0.4, hy - 0.22, hz), at(hx - 0.4, hy - 0.22, hz)], rgb(HOT));
    ctx.globalAlpha = 1; ctx.lineWidth = 1;
  }

  function draw(t) {
    ctx.clearRect(0, 0, w, h);
    sy = Math.sin(yaw); cy = Math.cos(yaw); sp = Math.sin(pitch); cp = Math.cos(pitch);
    const tall = FLOORS.length * (H + p.gap);
    // Room needed above and below the building's base, for any rotation.
    const below = 5.7 * sp + 0.25, roof = Math.max(5.7 * sp, tall * cp + 2.9 * sp) + 0.25;
    const tower = (MAST + 0.6) * cp + 3.8 * sp + 0.15; // crane at the far side of the site
    const above = roof + p.crane * Math.max(0, tower - roof) + p.sun * Math.max(0, 6.35 - roof);
    scale = Math.min(w / (11.6 + p.sun * 0.6), h / (above + below));
    oy = h / 2 + (above - below) / 2 * scale;

    // Light: fixed for the studio view, a moving sun for building performance.
    const day = still ? 0.28 : ((t - since) * 0.06 + 0.2) % 1;
    const sky = d => { const a = noon - 1.9 + d * 3.8, e = 0.3 + 0.75 * Math.sin(d * Math.PI); return [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)]; };
    const S = sky(day);
    let L = mix([0.42, 0.72, 0.55], S, p.sun);
    const len = Math.hypot(...L); L = L.map(v => v / len);

    // Storeys already built. The 4D sequence replays while the first interest is selected.
    const span = FLOORS.length + 1.4, total = span + 3.2;
    let built = still ? 99 : (t - since) * (mode === 'digital' ? 0.85 : 2.6);
    if (mode === 'digital' && !still) built %= total;
    if (mode !== 'digital' && mode !== 'rest') built = 99;
    const frameIn = f => ease((built - f) * 1.3), skinIn = f => ease((built - f - 0.85) * 1.3);
    const fresh = f => mode === 'digital' && !still ? 1 - clamp((built - f - 1.5) * 1.6) : 0;

    // Base board, site grid and shadow.
    const B = [-2, 7, -2, 5];
    box(B[0], B[1], B[2], B[3], 0, 0.16, [44, 104, 89], v => mix([15, 48, 40], [26, 74, 62], v), L);
    ctx.save();
    poly([at(B[0], 0, B[2]), at(B[1], 0, B[2]), at(B[1], 0, B[3]), at(B[0], 0, B[3])]);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,.09)'; ctx.lineWidth = 1;
    for (let x = B[0]; x <= B[1]; x++) line(at(x, 0, B[2]), at(x, 0, B[3]));
    for (let z = B[2]; z <= B[3]; z++) line(at(B[0], 0, z), at(B[1], 0, z));
    ctx.globalAlpha = 0.25 + 0.75 * p.panel;
    FLOORS.forEach(([a, b], f) => {
      const k = skinIn(f); if (!k) return;
      const y = (f + k) * H, ox = -L[0] / L[1] * y, oz = -L[2] / L[1] * y, pts = [];
      for (const x of [a, b]) for (const z of [0, DEPTH]) pts.push([x, z], [x + ox, z + oz]);
      poly(hull(pts).map(q => at(q[0], 0, q[1])), '#1d4f43');
    });
    TREES.forEach(([x, z, s]) => {
      const c = at(x - L[0] / L[1] * s * 0.7, 0, z - L[2] / L[1] * s * 0.7);
      ctx.fillStyle = '#1d4f43'; ctx.beginPath(); ctx.ellipse(c[0], c[1], s * 0.36 * scale, s * 0.36 * scale * sp, 0, 0, 7); ctx.fill();
    });
    ctx.restore(); ctx.globalAlpha = 1;

    const sun = () => {
      if (p.sun < 0.02) return;
      const R = 5.9, spot = d => { const v = sky(d); return at(CX + v[0] * R, v[1] * R, CZ + v[2] * R); };
      ctx.globalAlpha = p.sun; ctx.setLineDash([3, 6]); ctx.strokeStyle = 'rgba(255,190,140,.8)'; ctx.beginPath();
      for (let i = 0; i <= 40; i++) ctx[i ? 'lineTo' : 'moveTo'](...spot(i / 40));
      ctx.stroke(); ctx.setLineDash([]);
      const c = spot(day), edge = clamp(Math.min(day, 1 - day) * 14);
      ctx.globalAlpha = p.sun * edge; ctx.fillStyle = rgb(HOT); ctx.beginPath(); ctx.arc(c[0], c[1], scale * 0.26, 0, 7); ctx.fill();
      ctx.globalAlpha = 1;
    };
    const sunBehind = S[0] * sy + S[2] * cy < 0;
    if (sunBehind) sun();
    TREES.filter(q => near(q[0], q[1]) < 0).sort((a, b) => near(a[0], a[1]) - near(b[0], b[1])).forEach(tree);
    const craneBehind = near(...CRANE) < 0;
    const top = clamp(built, 0, FLOORS.length) * H;
    if (p.crane > 0.02 && craneBehind) crane(t, top);

    const deck = mix([232, 241, 237], LIT, L[1] * 0.6);
    const floorTop = p.sun ? mix(deck, mix(WARM, HOT, clamp(L[1] * 0.9 - 0.15)), p.sun * 0.85) : deck;
    for (let f = 0; f <= FLOORS.length; f++) {
      const own = FLOORS[f], foot = FLOORS[Math.max(0, f - 1)], k = f ? skinIn(f - 1) : 1;
      // Slab: the roof of the storey below.
      if (k > 0.02) {
        ctx.globalAlpha = (0.2 + 0.8 * p.panel) * clamp(k * 1.5);
        const y = f ? level(f - 1) + H + p.gap * 0.5 + (1 - k) * 0.6 : 0.04;
        const e = 0.05;
        box(foot[0] - e, foot[1] + e, -e, DEPTH + e, y, f ? SLAB : 0.04, mix(floorTop, HOT, f ? fresh(f - 1) * 0.5 : 0), v => mix(SHADE, LIT, 0.1 + v * 0.8), L);
        ctx.globalAlpha = 1;
      }
      if (!own) break;
      const fk = frameIn(f), pk = skinIn(f), mine = panels.filter(q => q.f === f);
      const facing = q => q.nx * sy + q.nz * cy > 0;
      if (pk > 0.02) mine.filter(q => !facing(q)).forEach(q => panel(q, t, L, pk, fresh(f)));
      if (fk > 0.02 && (pk < 0.98 || p.out > 0.02 || p.panel < 0.98)) {
        ctx.globalAlpha = fk * p.frame; ctx.lineWidth = scale * 0.07; ctx.strokeStyle = rgb(mix([226, 238, 233], HOT, fresh(f)));
        const y = level(f);
        for (let x = own[0]; x <= own[1]; x++) for (let z = 0; z <= DEPTH; z++) line(at(x, y, z), at(x, y + (H - SLAB) * fk, z));
        ctx.lineWidth = 1; ctx.globalAlpha = 1;
      }
      if (pk > 0.02) mine.filter(facing).sort((a, b) => near(a.x, a.z) - near(b.x, b.z)).forEach(q => panel(q, t, L, pk, fresh(f)));
    }

    if (p.net > 0.02) {
      const spot = n => at(n.x, level(n.f) + H * 0.5, n.z);
      ctx.globalAlpha = p.net; ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 1;
      links.forEach(l => line(spot(l.a), spot(l.b)));
      ctx.fillStyle = '#fff';
      nodes.forEach(n => { const c = spot(n); ctx.beginPath(); ctx.arc(c[0], c[1], scale * (0.035 + n.r * 0.035), 0, 7); ctx.fill(); });
      ctx.fillStyle = rgb(HOT);
      links.forEach(l => {
        if (l.r > 0.3) return;
        const u = still ? l.r : (t * 0.35 + l.r * 9) % 1, a = spot(l.a), b = spot(l.b);
        ctx.beginPath(); ctx.arc(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, scale * 0.085, 0, 7); ctx.fill();
      });
      ctx.globalAlpha = 1;
    }
    if (p.crane > 0.02 && !craneBehind) crane(t, top);
    TREES.filter(q => near(q[0], q[1]) >= 0).sort((a, b) => near(a[0], a[1]) - near(b[0], b[1])).forEach(tree);
    if (!sunBehind) sun();
  }

  function frame(ms) {
    raf = 0;
    const t = ms / 1000, dt = Math.min(0.05, t - last || 0.016);
    last = t;
    const goal = MODES[mode], k = still ? 1 : 1 - Math.exp(-dt * 4.5);
    for (const key in p) p[key] += (goal[key] - p[key]) * k;
    if (!still && !drag) yaw += dt * 0.07 * (1 - p.sun);
    draw(t);
    if (!still) queue();
  }
  function queue() { if (!raf && seen && !document.hidden) raf = requestAnimationFrame(frame); }

  function size() {
    const r = canvas.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
    if (!r.width) return;
    w = r.width; h = r.height;
    canvas.width = Math.round(w * d); canvas.height = Math.round(h * d);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.lineJoin = 'round';
    queue();
  }

  canvas.addEventListener('pointerdown', e => { drag = [e.clientX, e.clientY, yaw, pitch]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    if (!drag) return;
    yaw = drag[2] - (e.clientX - drag[0]) * 0.009;
    if (e.pointerType === 'mouse') pitch = clamp(drag[3] + (e.clientY - drag[1]) * 0.005, 0.22, 1.05);
    queue();
  });
  for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { drag = null; });

  const resize = new ResizeObserver(size);
  resize.observe(canvas);
  const visible = new IntersectionObserver(([e]) => { seen = e.isIntersecting; queue(); });
  visible.observe(canvas);
  document.addEventListener('visibilitychange', queue);
  since = performance.now() / 1000;
  size();

  window.setModel = name => {
    mode = MODES[name] ? name : 'rest';
    since = mode === 'rest' ? -99 : performance.now() / 1000;
    noon = Math.PI / 2 - yaw; // the sun crosses on the viewer's side, so the lit facades are visible
    queue();
  };
})();
