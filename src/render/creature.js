// Procedural creature art. A player should be able to read a build from its look:
// size → scale, speed → slender body + big forked tail, armour → plates, hunter → jaws (+ lure if it glows),
// filter-feeder → tendrils, scavenger → eel-like segments, glow → photophores, senses → eyes, lungs → legs.

export const VIS = 1.7; // visual exaggeration over sim size so builds are readable on a phone

export function bodyDims(g) {
  const scav = g.diet === 'scavenger';
  const L = (14 + g.size * 7) * (scav ? 1.3 : 1);
  let h = 0.3 - g.speed * 0.025 + g.armour * 0.022 + (g.diet === 'filter' && g.size >= 3 ? 0.06 : 0) + (g.diet === 'grazer' ? 0.05 : 0);
  if (scav) h = 0.13 + g.armour * 0.015;
  return { L, H: L * h };
}

const TAU = Math.PI * 2;

/**
 * Draw one creature facing +x centred on (0,0) in the current transform, in sim units.
 * phase: animation phase (radians). hue: 0-359. opts: { glowBoost, detail }
 */
export function drawCreature(ctx, g, hue, phase, opts = {}) {
  const { L, H } = bodyDims(g);
  const scav = g.diet === 'scavenger';
  const N = scav ? 16 : 10;
  const amp = L * (scav ? 0.12 : 0.07) * (0.7 + g.speed * 0.08);
  const sat = 70, detail = opts.detail ?? 1, LW = opts.lw ?? 1;
  const xs = [], ys = [], ws = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    xs.push(L / 2 - t * L);
    ys.push(Math.sin(phase - t * (scav ? 9 : 5)) * amp * Math.pow(t, 1.4));
    let w = H * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.1 + 0.06)), 0.65) * (1 - 0.6 * t);
    if (scav) w = H * (t < 0.08 ? 0.6 + t * 5 : 1 - t * 0.7);
    ws.push(Math.max(0.4, w));
  }
  const angAt = (i) => Math.atan2(ys[Math.min(N, i + 1)] - ys[Math.max(0, i - 1)], xs[Math.min(N, i + 1)] - xs[Math.max(0, i - 1)]) + Math.PI;

  // --- tail fin ---
  const tx = xs[N], ty = ys[N], ta = angAt(N);
  const tailLen = H * (0.9 + g.speed * 0.28) * (scav ? 0.6 : 1);
  const fork = g.speed >= 3 && !scav;
  ctx.save();
  ctx.translate(tx, ty);
  ctx.rotate(ta);
  ctx.beginPath();
  ctx.moveTo(L * 0.04, 0);
  if (fork) {
    ctx.quadraticCurveTo(-tailLen * 0.4, -tailLen * 0.2, -tailLen, -tailLen * 0.75);
    ctx.quadraticCurveTo(-tailLen * 0.55, -tailLen * 0.05, -tailLen * 0.45, 0);
    ctx.quadraticCurveTo(-tailLen * 0.55, tailLen * 0.05, -tailLen, tailLen * 0.75);
    ctx.quadraticCurveTo(-tailLen * 0.4, tailLen * 0.2, L * 0.04, 0);
  } else {
    ctx.quadraticCurveTo(-tailLen * 0.5, -tailLen * 0.55, -tailLen, -tailLen * 0.4);
    ctx.quadraticCurveTo(-tailLen * 0.8, 0, -tailLen, tailLen * 0.4);
    ctx.quadraticCurveTo(-tailLen * 0.5, tailLen * 0.55, L * 0.04, 0);
  }
  ctx.fillStyle = `hsla(${hue},${sat}%,45%,0.45)`;
  ctx.fill();
  ctx.lineWidth = LW * (0.5);
  ctx.strokeStyle = `hsla(${hue},100%,75%,0.8)`;
  ctx.stroke();
  ctx.restore();

  // --- dorsal + pectoral fins ---
  if (!scav && g.speed >= 2) {
    const i = (N * 0.35) | 0;
    ctx.beginPath();
    ctx.moveTo(xs[i] + L * 0.12, ys[i] - ws[i] * 0.9);
    ctx.quadraticCurveTo(xs[i] - L * 0.02, ys[i] - ws[i] - H * (0.5 + g.speed * 0.12), xs[i] - L * 0.18, ys[i + 2] - ws[i + 2] * 0.9);
    ctx.fillStyle = `hsla(${hue},${sat}%,50%,0.35)`;
    ctx.fill();
    ctx.strokeStyle = `hsla(${hue},100%,75%,0.6)`;
    ctx.lineWidth = LW * (0.4);
    ctx.stroke();
  }

  // --- body ---
  ctx.beginPath();
  ctx.moveTo(xs[0] + H * 0.25, ys[0]);
  for (let i = 0; i <= N; i++) ctx.lineTo(xs[i], ys[i] - ws[i]);
  for (let i = N; i >= 0; i--) ctx.lineTo(xs[i], ys[i] + ws[i]);
  ctx.closePath();
  const grad = ctx.createLinearGradient(0, -H, 0, H);
  const glass = g.size === 0 && g.armour === 0;
  grad.addColorStop(0, `hsla(${hue},${sat}%,${glass ? 35 : 22}%,${glass ? 0.45 : 0.92})`);
  grad.addColorStop(0.6, `hsla(${hue},${sat}%,${glass ? 45 : 32}%,${glass ? 0.4 : 0.9})`);
  grad.addColorStop(1, `hsla(${(hue + 20) % 360},${sat}%,${glass ? 60 : 50}%,${glass ? 0.5 : 0.85})`);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = LW * (0.7);
  ctx.strokeStyle = `hsla(${hue},100%,78%,0.95)`;
  ctx.stroke();
  if (glass && detail) { // visible spine in transparent creatures
    ctx.beginPath();
    for (let i = 1; i < N; i++) (i === 1 ? ctx.moveTo : ctx.lineTo).call(ctx, xs[i], ys[i]);
    ctx.strokeStyle = `hsla(${hue},100%,85%,0.6)`;
    ctx.lineWidth = LW * (0.4);
    ctx.stroke();
  }
  if (scav && detail) { // segment rings
    ctx.strokeStyle = `hsla(${hue},80%,70%,0.35)`;
    ctx.lineWidth = LW * (0.35);
    for (let i = 2; i < N; i += 2) { ctx.beginPath(); ctx.moveTo(xs[i], ys[i] - ws[i]); ctx.lineTo(xs[i], ys[i] + ws[i]); ctx.stroke(); }
  }

  // --- armour plates ---
  if (g.armour > 0) {
    const plates = Math.min(N - 2, 2 + g.armour * 2);
    for (let k = 0; k < plates; k++) {
      const i = 1 + Math.floor((k / plates) * (N - 3));
      const r = ws[i] * 0.95;
      ctx.beginPath();
      ctx.arc(xs[i] - L * 0.03, ys[i] - r * 0.1, r, Math.PI * 1.12, Math.PI * 1.88);
      ctx.strokeStyle = `hsla(${(hue + 30) % 360},60%,${60 + g.armour * 5}%,0.85)`;
      ctx.lineWidth = LW * (0.5 + g.armour * 0.25);
      ctx.stroke();
    }
  }

  // --- mouth / feeding gear ---
  const hx = xs[0], hy = ys[0];
  if (g.diet === 'hunter') {
    const jaw = H * (0.45 + g.size * 0.08);
    const open = 0.25 + 0.15 * Math.sin(phase * 0.5);
    ctx.save();
    ctx.translate(hx - jaw * 0.2, hy + H * 0.15);
    ctx.beginPath();
    ctx.moveTo(jaw * 0.3, 0);
    ctx.lineTo(-jaw * 0.6, -jaw * open * 0.6);
    ctx.lineTo(-jaw * 0.6, jaw * open);
    ctx.closePath();
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = LW * (0.3);
    const teeth = 3 + g.size;
    for (let k = 0; k < teeth; k++) {
      const f = k / teeth;
      const x = jaw * 0.25 - f * jaw * 0.8;
      ctx.beginPath(); ctx.moveTo(x, -jaw * open * 0.5 * (1 - f)); ctx.lineTo(x - jaw * 0.05, -jaw * open * 0.5 * (1 - f) + jaw * 0.18); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, jaw * open * (1 - f)); ctx.lineTo(x - jaw * 0.05, jaw * open * (1 - f) - jaw * 0.18); ctx.stroke();
    }
    ctx.restore();
    if (g.glow >= 2) { // anglerfish lure
      const sx = hx - L * 0.12, sy = hy - H * 0.8;
      const bx = hx + L * 0.25 + Math.sin(phase * 0.7) * L * 0.05, by = hy - H * 1.6 - L * 0.12;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(hx + L * 0.1, by - L * 0.15, bx, by);
      ctx.strokeStyle = `hsla(${hue},60%,70%,0.7)`;
      ctx.lineWidth = LW * (0.4);
      ctx.stroke();
      glowDot(ctx, bx, by, 1.5 + g.glow * 0.7, (hue + 60) % 360, 1);
    }
  } else if (g.diet === 'filter') {
    const n = 3 + Math.min(4, g.size + 1);
    ctx.lineWidth = LW * (0.35);
    for (let k = 0; k < n; k++) {
      const a = 0.25 + (k / n) * 1.1;
      const len = L * (0.3 + 0.08 * g.size);
      const sway = Math.sin(phase * 0.6 + k) * 0.25;
      ctx.beginPath();
      ctx.moveTo(hx - L * 0.05, hy + H * 0.3);
      ctx.quadraticCurveTo(hx + Math.cos(a) * len * 0.5, hy + H * 0.3 + Math.sin(a) * len * 0.5, hx + Math.cos(a + sway) * len * 0.2, hy + H * 0.3 + Math.sin(a + sway) * len);
      ctx.strokeStyle = `hsla(${(hue + 40) % 360},100%,80%,0.55)`;
      ctx.stroke();
    }
  } else if (g.diet === 'grazer') {
    ctx.beginPath();
    ctx.ellipse(hx + H * 0.1, hy + H * 0.2, H * 0.28, H * 0.2, 0, 0, TAU);
    ctx.fillStyle = `hsla(${(hue + 20) % 360},60%,65%,0.8)`;
    ctx.fill();
  } else if (g.diet === 'scavenger') {
    ctx.lineWidth = LW * (0.35);
    ctx.strokeStyle = `hsla(${hue},80%,80%,0.6)`;
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath();
      ctx.moveTo(hx, hy + k * H * 0.3);
      ctx.quadraticCurveTo(hx + L * 0.08, hy + k * H * 0.6 + Math.sin(phase + k) * H * 0.3, hx + L * 0.12, hy + k * H * 0.9);
      ctx.stroke();
    }
  }

  // --- legs (lungs) ---
  if (g.amphib > 0) {
    ctx.strokeStyle = `hsla(${hue},50%,65%,0.9)`;
    ctx.lineWidth = LW * (0.6 + g.amphib * 0.2);
    for (const f of [0.3, 0.6]) {
      const i = (N * f) | 0;
      const sw = Math.sin(phase * 1.3 + f * 6) * H * 0.4;
      ctx.beginPath();
      ctx.moveTo(xs[i], ys[i] + ws[i] * 0.8);
      ctx.lineTo(xs[i] + sw * 0.5, ys[i] + ws[i] + H * 0.5);
      ctx.lineTo(xs[i] + sw + H * 0.3, ys[i] + ws[i] + H * 0.6);
      ctx.stroke();
    }
  }

  // --- eye ---
  const er = 0.9 + g.sense * 0.55 + (g.size >= 3 ? 0.4 : 0);
  const ex = hx - L * 0.12, ey = hy - ws[1] * 0.3;
  ctx.beginPath();
  ctx.arc(ex, ey, er, 0, TAU);
  ctx.fillStyle = 'rgba(230,250,255,0.9)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(ex + er * 0.25, ey, er * 0.55, 0, TAU);
  ctx.fillStyle = '#000';
  ctx.fill();

  // --- photophores ---
  if (g.glow > 0) {
    const n = g.glow * 3;
    for (let k = 0; k < n; k++) {
      const t = 0.15 + (k / n) * 0.7;
      const i = Math.min(N, Math.round(t * N));
      const row = k % 2 ? 0.55 : 0.2;
      glowDot(ctx, xs[i], ys[i] + ws[i] * row, 0.7 + g.glow * 0.15, (hue + 50) % 360, 0.9 * (opts.glowBoost ?? 1));
    }
  }
}

export function glowDot(ctx, x, y, r, hue, a) {
  const prev = ctx.globalCompositeOperation;
  ctx.globalCompositeOperation = 'lighter';
  const gr = ctx.createRadialGradient(x, y, 0, x, y, r * 3);
  gr.addColorStop(0, `hsla(${hue},100%,85%,${a})`);
  gr.addColorStop(0.3, `hsla(${hue},100%,65%,${a * 0.5})`);
  gr.addColorStop(1, `hsla(${hue},100%,50%,0)`);
  ctx.fillStyle = gr;
  ctx.fillRect(x - r * 3, y - r * 3, r * 6, r * 6);
  ctx.globalCompositeOperation = prev;
}

// ---- sprite cache: pre-rendered animation frames per genome+hue ----
export const FRAMES = 8;
const cache = new Map();

export function spriteFor(g, hue, pxPerUnit) {
  const key = g.key + '|' + hue + '|' + pxPerUnit;
  let s = cache.get(key);
  if (s) return s;
  const { L, H } = bodyDims(g);
  const wU = L * 2.1, hU = Math.max(H * 2 + L * 0.9, L * 0.9) + (g.glow >= 2 && g.diet === 'hunter' ? L * 0.5 : 0);
  const scale = pxPerUnit * VIS;
  const w = Math.ceil(wU * scale), h = Math.ceil(hU * scale);
  const frames = [];
  for (let f = 0; f < FRAMES; f++) {
    const c = makeCanvas(w, h);
    const ctx = c.getContext('2d');
    ctx.translate(w / 2 + L * 0.25 * scale, h / 2 + (g.glow >= 2 && g.diet === 'hunter' ? L * 0.25 * scale : 0));
    ctx.scale(scale, scale);
    drawCreature(ctx, g, hue, (f / FRAMES) * TAU, { detail: pxPerUnit > 0.8 ? 1 : 0 });
    frames.push(c);
  }
  s = { frames, w, h, ox: w / 2 + L * 0.25 * scale, oy: h / 2 + (g.glow >= 2 && g.diet === 'hunter' ? L * 0.25 * scale : 0), scale };
  if (cache.size > 400) cache.clear();
  cache.set(key, s);
  return s;
}

export function clearSprites() { cache.clear(); }

export function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(Math.max(1, w), Math.max(1, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, w); c.height = Math.max(1, h);
  return c;
}

const haloCache = new Map();
/** Soft additive halo sprite for a hue. */
export function haloSprite(hue) {
  hue = Math.round(hue / 5) * 5;
  let c = haloCache.get(hue);
  if (c) return c;
  c = makeCanvas(64, 64);
  const ctx = c.getContext('2d');
  const gr = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, `hsla(${hue},100%,75%,0.55)`);
  gr.addColorStop(0.25, `hsla(${hue},100%,60%,0.22)`);
  gr.addColorStop(0.6, `hsla(${hue},100%,50%,0.06)`);
  gr.addColorStop(1, `hsla(${hue},100%,50%,0)`);
  ctx.fillStyle = gr;
  ctx.fillRect(0, 0, 64, 64);
  haloCache.set(hue, c);
  return c;
}
