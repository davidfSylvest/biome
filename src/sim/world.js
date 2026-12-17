// Terrain + environment layout. Side-view cross-section: y grows downward (depth).
// Everything is integer maths so every device builds an identical world.
import { Rng } from './rng.js';

export const W = 1000, H = 1600; // world units
export const FP = 16; // fixed-point subunits per unit
export const COL = 10; // ground profile resolution (units)
export const NCOL = W / COL + 1;
export const RK = 25; // rock mask resolution
export const RCOLS = W / RK, RROWS = H / RK;
export const PC = 50; // plankton cell size
export const PCOLS = W / PC, PROWS = H / PC;

function lerpInt(a, b, num, den) { return a + Math.trunc(((b - a) * num) / den); }

/** Smooth triangle wave in permille (0..1000) — deterministic replacement for sin. */
export function wave(t, period, offset = 0) {
  const ph = (((t + offset) % period) + period) % period;
  const tri = Math.abs(Math.trunc((2000 * ph) / period) - 1000); // 1000..0..1000
  return Math.trunc((tri * tri * (3000 - 2 * tri)) / 1000000); // smoothstep
}

export function buildWorld(biome, seed) {
  const rng = new Rng(seed ^ 0x9e3779b9);
  const groundY = new Int32Array(NCOL);
  const pts = biome.ground || [[0, 1540], [1000, 1540]];
  for (let c = 0; c < NCOL; c++) {
    const x = c * COL;
    let i = 0;
    while (i < pts.length - 2 && pts[i + 1][0] < x) i++;
    const [x0, y0] = pts[i], [x1, y1] = pts[Math.min(i + 1, pts.length - 1)];
    groundY[c] = x1 === x0 ? y0 : lerpInt(y0, y1, x - x0, x1 - x0);
  }
  // value noise on top of the control profile
  const amp = biome.groundNoise ?? 30;
  if (amp > 0) {
    const knots = [];
    for (let k = 0; k <= W / 50 + 1; k++) knots.push(rng.range(-amp, amp));
    for (let c = 0; c < NCOL; c++) {
      const x = c * COL, k = (x / 50) | 0, f = x % 50;
      groundY[c] += lerpInt(knots[k], knots[k + 1], f, 50);
    }
  }
  for (let c = 0; c < NCOL; c++) groundY[c] = Math.max(60, Math.min(H - 20, groundY[c]));

  const rock = new Uint8Array(RCOLS * RROWS);
  const rocks = (biome.rocks || []).slice();
  for (let i = 0; i < (biome.rockCount || 0); i++) {
    const x = rng.range(40, W - 40);
    const gy = groundY[(x / COL) | 0];
    rocks.push([x, gy - rng.range(10, 120), rng.range(25, 60)]);
  }
  for (const [rx, ry, rr] of rocks) {
    for (let gy = 0; gy < RROWS; gy++) for (let gx = 0; gx < RCOLS; gx++) {
      const cx = gx * RK + RK / 2, cy = gy * RK + RK / 2;
      const dx = cx - rx, dy = cy - ry;
      if (dx * dx + dy * dy <= rr * rr) rock[gy * RCOLS + gx] = 1;
    }
  }

  const patches = [];
  for (const p of biome.patches || []) {
    const x = p.x;
    const onLand = !!p.land;
    const y = p.y != null ? p.y : groundY[(x / COL) | 0] - (p.r || 40) / 2;
    patches.push({ x: x * FP, y: y * FP, r: (p.r || 45) * FP, cap: p.cap || 100000, amt: p.cap || 100000, land: onLand, glow: !!p.glow, regen: p.regen ?? 20, rate: p.rate ?? (biome.patchRate ?? 300) });
  }
  // keep patches reachable: carve rock away around them
  for (const p of patches) {
    const px = p.x / FP, py = p.y / FP, rr = p.r / FP + 20;
    for (let gy = 0; gy < RROWS; gy++) for (let gx = 0; gx < RCOLS; gx++) {
      const dx = gx * RK + RK / 2 - px, dy = gy * RK + RK / 2 - py;
      if (dx * dx + dy * dy <= rr * rr) rock[gy * RCOLS + gx] = 0;
    }
  }
  // rocks must rest on something: drop any cell not connected to a cell that touches the ground
  {
    const keep = new Uint8Array(RCOLS * RROWS), stack = [];
    for (let gy = 0; gy < RROWS; gy++) for (let gx = 0; gx < RCOLS; gx++) {
      const i = gy * RCOLS + gx;
      if (rock[i] && (gy + 1) * RK >= groundY[Math.min(NCOL - 1, ((gx * RK + RK / 2) / COL) | 0)] - 4) { keep[i] = 1; stack.push(i); }
    }
    while (stack.length) {
      const i = stack.pop(), gx = i % RCOLS, gy = (i / RCOLS) | 0;
      for (const [nx, ny] of [[gx - 1, gy], [gx + 1, gy], [gx, gy - 1], [gx, gy + 1]]) {
        if (nx < 0 || ny < 0 || nx >= RCOLS || ny >= RROWS) continue;
        const j = ny * RCOLS + nx;
        if (rock[j] && !keep[j]) { keep[j] = 1; stack.push(j); }
      }
    }
    rock.set(keep);
  }
  const vents = (biome.vents || []).map((x) => ({ x: x * FP, y: (groundY[(x / COL) | 0] - 10) * FP }));
  for (const v of vents) patches.push({ x: v.x, y: v.y - 50 * FP, r: 70 * FP, cap: 200000, amt: 200000, land: false, glow: true, regen: 60, rate: 300, vent: true });

  return { groundY, rock, patches, vents, surfaceY: biome.surfaceY ?? 30 };
}

export class Env {
  constructor(biome, seed) {
    this.biome = biome;
    const w = buildWorld(biome, seed);
    this.groundY = w.groundY;
    this.rock = w.rock;
    this.patches = w.patches;
    this.vents = w.vents;
    this.surfaceY = w.surfaceY;
    this.waterTop = new Int32Array(NCOL);
    this.plankton = new Int32Array(PCOLS * PROWS);
    this.pcap = new Int32Array(PCOLS * PROWS);
    this.level = this.surfaceY;
    this.updateWater(0);
    this.updateCaps(0);
    for (let i = 0; i < this.plankton.length; i++) this.plankton[i] = (this.pcap[i] * 6) / 10 | 0;
  }

  tideLevel(t) {
    const td = this.biome.tide;
    if (!td) return this.surfaceY;
    return this.surfaceY + Math.trunc((td.range * wave(t, td.period)) / 1000);
  }

  updateWater(t) {
    const L = (this.level = this.tideLevel(t));
    const high = this.surfaceY;
    const g = this.groundY, n = NCOL;
    // rim heights (min y = highest ground) to the left and right of each column
    const left = new Int32Array(n), right = new Int32Array(n);
    let m = 1e9;
    for (let c = 0; c < n; c++) { m = Math.min(m, g[c]); left[c] = m; }
    m = 1e9;
    for (let c = n - 1; c >= 0; c--) { m = Math.min(m, g[c]); right[c] = m; }
    const seaRight = this.biome.seaSide !== 'left';
    for (let c = 0; c < n; c++) {
      // connected to the open sea if every column toward the sea is below the tide level
      const toward = seaRight ? right[c] : left[c];
      let top = toward > L ? L : 1e9;
      // trapped pool water left over from high tide
      const trapped = Math.max(high, Math.max(left[c], right[c]));
      if (trapped < g[c]) top = Math.min(top, trapped);
      this.waterTop[c] = top >= g[c] ? g[c] : top; // == ground means dry column
    }
  }

  lightAt(yUnits) {
    const [top, bot] = this.biome.light || [100, 30];
    return top + Math.trunc(((bot - top) * Math.max(0, Math.min(H, yUnits))) / H);
  }

  bandY(t) {
    const d = this.biome.dvm;
    if (!d) return -1;
    return d.from + Math.trunc(((d.to - d.from) * wave(t, d.period)) / 1000);
  }

  updateCaps(t) {
    const base = this.biome.plankton ?? 16000;
    const band = this.bandY(t), fb = this.biome.foodBand;
    for (let r = 0; r < PROWS; r++) for (let c = 0; c < PCOLS; c++) {
      const x = c * PC + PC / 2, y = r * PC + PC / 2;
      const i = r * PCOLS + c;
      if (!this.isWaterU(x, y)) { this.pcap[i] = 0; continue; }
      let cap = Math.trunc((base * (35 + Math.trunc((65 * this.lightAt(y)) / 100))) / 100);
      if (band >= 0) cap = Math.trunc((base * Math.max(10, 100 - Math.trunc((Math.abs(y - band) * 100) / 260))) / 100);
      else if (fb) cap = Math.trunc((base * Math.max(8, 100 - Math.trunc((Math.abs(y - fb.y) * 100) / fb.w))) / 100); // food layer (marine snow, scattering layer)
      this.pcap[i] = cap;
    }
  }

  growPlankton() {
    const p = this.plankton, cap = this.pcap;
    const rate = this.biome.planktonGrowth ?? 120;
    for (let i = 0; i < p.length; i++) {
      const k = cap[i];
      if (k <= 0) { p[i] = p[i] > 0 ? (p[i] * 9) / 10 | 0 : 0; continue; }
      const a = p[i];
      if (a > k) { p[i] = a - ((a - k) >> 4) - 1; continue; }
      p[i] = Math.min(k, a + Math.trunc(((a + (k >> 3)) * (k - a) * rate) / (k * 1000)) + 1);
    }
  }

  // ---- spatial queries (units) ----
  col(x) { return x < 0 ? 0 : x >= W ? NCOL - 1 : (x / COL) | 0; }
  rockU(x, y) {
    if (x < 0 || y < 0 || x >= W || y >= H) return true;
    return this.rock[((y / RK) | 0) * RCOLS + ((x / RK) | 0)] === 1;
  }
  solidU(x, y) {
    if (x < 0 || x >= W || y >= H) return true;
    return y >= this.groundY[this.col(x)] || this.rockU(x, y);
  }
  isWaterU(x, y) {
    if (x < 0 || x >= W || y < 0 || y >= H) return false;
    const c = this.col(x);
    return y > this.waterTop[c] && y < this.groundY[c] && !this.rockU(x, y);
  }
  pIndex(x, y) {
    const c = Math.max(0, Math.min(PCOLS - 1, (x / PC) | 0));
    const r = Math.max(0, Math.min(PROWS - 1, (y / PC) | 0));
    return r * PCOLS + c;
  }
  hasLand() {
    for (let c = 0; c < NCOL; c++) if (this.waterTop[c] >= this.groundY[c] || this.groundY[c] < this.level) return true;
    return false;
  }
}
