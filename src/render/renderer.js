// World renderer: Canvas 2D, additive glow, cached sprites. Pure view: never mutates sim state
// (except draining the cosmetic `sim.fx` queue).
import { W, H, FP, PCOLS, PROWS, NCOL, COL, RK, RCOLS, RROWS } from '../sim/world.js';
import { spriteFor, haloSprite, FRAMES, VIS, makeCanvas, clearSprites } from './creature.js';

const QUALITY = {
  low: { dpr: 1, snow: 50, halos: false, rays: false, haze: true, fx: 20 },
  med: { dpr: 1.5, snow: 110, halos: true, rays: true, haze: true, fx: 60 },
  high: { dpr: 2, snow: 200, halos: true, rays: true, haze: true, fx: 120 },
};

function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }

export class Renderer {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.cam = { x: W / 2, y: H / 2, zoom: 1 };
    this.snow = [];
    this.setQuality(opts.quality || 'med');
    this.sim = null;
    this.time = 0;
    this.fx = [];
    this.highlight = -1;
    this.selected = null;
    this.resize();
  }

  setQuality(q) {
    this.qname = QUALITY[q] ? q : 'med';
    this.q = QUALITY[this.qname];
    this.resize?.();
  }

  resize() {
    if (!this.canvas) return;
    const r = this.canvas.getBoundingClientRect();
    this.cssW = Math.max(1, r.width || this.canvas.clientWidth || 360);
    this.cssH = Math.max(1, r.height || this.canvas.clientHeight || 640);
    this.dpr = Math.min(window.devicePixelRatio || 1, this.q.dpr);
    this.canvas.width = Math.round(this.cssW * this.dpr);
    this.canvas.height = Math.round(this.cssH * this.dpr);
    this.baseScale = Math.min(this.cssW / W, (this.cssH * 1.25) / H);
    this.vignette = null;
    this.clampCam();
    const target = this.q.snow;
    while (this.snow.length < target) this.snow.push(this.newSnow(true));
    this.snow.length = target;
  }

  get scale() { return this.baseScale * this.cam.zoom; }

  clampCam() {
    const s = this.scale, hw = this.cssW / 2 / s, hh = this.cssH / 2 / s;
    this.cam.x = hw * 2 >= W ? W / 2 : Math.max(hw, Math.min(W - hw, this.cam.x));
    this.cam.y = hh * 2 >= H ? H / 2 : Math.max(hh, Math.min(H - hh, this.cam.y));
  }

  screenToWorld(sx, sy) {
    const s = this.scale;
    return [(sx - this.cssW / 2) / s + this.cam.x, (sy - this.cssH / 2) / s + this.cam.y];
  }

  pan(dx, dy) { this.cam.x -= dx / this.scale; this.cam.y -= dy / this.scale; this.clampCam(); }
  zoomAt(f, sx, sy) {
    const [wx, wy] = this.screenToWorld(sx, sy);
    this.cam.zoom = Math.max(1, Math.min(5, this.cam.zoom * f));
    const s = this.scale;
    this.cam.x = wx - (sx - this.cssW / 2) / s;
    this.cam.y = wy - (sy - this.cssH / 2) / s;
    this.clampCam();
  }
  resetCam() { this.cam = { x: W / 2, y: H / 2, zoom: 1 }; this.clampCam(); }

  newSnow(anywhere) {
    const layer = Math.random() < 0.5 ? 0 : Math.random() < 0.6 ? 1 : 2;
    return { x: Math.random(), y: anywhere ? Math.random() : -0.02, layer, v: 0.004 + layer * 0.004 + Math.random() * 0.003, w: Math.random() * 6.28 };
  }

  setSim(sim, hues) {
    this.sim = sim;
    this.hues = hues;
    this.biome = sim.biome;
    this.pal = sim.biome.palette.map(hexToRgb);
    this.buildTerrain();
    this.haze = makeCanvas(PCOLS, PROWS);
    this.hazeData = this.haze.getContext('2d').createImageData(PCOLS, PROWS);
    this.hazeTick = -1;
    this.fx = [];
    this.selected = null;
    this.stars = Array.from({ length: 90 }, () => [Math.random() * W, Math.random() * 600, Math.random()]);
    this.kelp = [];
    if (this.biome.kelp) {
      for (let i = 0; i < 26; i++) {
        const x = 20 + ((i * 37.7) % 960);
        this.kelp.push({ x, h: 180 + ((i * 53) % 260), ph: i * 1.7 });
      }
    }
    this.smoke = [];
  }

  buildTerrain() {
    const env = this.sim.env, s = 0.75;
    const c = makeCanvas(Math.ceil(W * s), Math.ceil(H * s));
    const ctx = c.getContext('2d');
    ctx.scale(s, s);
    const [, , acc, ter] = this.biome.palette;
    // ground body
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let i = 0; i < NCOL; i++) ctx.lineTo(i * COL, env.groundY[i]);
    ctx.lineTo(W, H);
    ctx.closePath();
    let gmin = H;
    for (let i = 0; i < NCOL; i++) gmin = Math.min(gmin, env.groundY[i]);
    const lift = (hex, k) => { const n = parseInt(hex.slice(1), 16); return `rgb(${Math.min(255, ((n >> 16) & 255) * k) | 0},${Math.min(255, ((n >> 8) & 255) * k) | 0},${Math.min(255, (n & 255) * k) | 0})`; };
    const gr = ctx.createLinearGradient(0, gmin, 0, H);
    gr.addColorStop(0, lift(ter, this.biome.land ? 2.6 : 1.6));
    gr.addColorStop(0.35, ter);
    gr.addColorStop(1, '#000');
    ctx.fillStyle = gr;
    ctx.fill();
    // speckle texture
    for (let i = 0; i < 900; i++) {
      const x = (i * 97.31) % W, col = (x / COL) | 0;
      const y = env.groundY[col] + ((i * 61.7) % (H - env.groundY[col] + 1));
      ctx.fillStyle = `rgba(255,255,255,${0.02 + ((i * 13) % 7) / 300})`;
      ctx.fillRect(x, y, 1.6, 1.6);
    }
    // rocks: one merged silhouette with a top rim light, not a pile of discs
    const rc = makeCanvas(c.width, c.height), rx = rc.getContext('2d');
    rx.scale(s, s);
    rx.fillStyle = '#fff';
    rx.beginPath();
    for (let gy = 0; gy < RROWS; gy++) for (let gx = 0; gx < RCOLS; gx++) {
      if (!env.rock[gy * RCOLS + gx]) continue;
      const x = gx * RK + RK / 2, y = gy * RK + RK / 2, j = (((gx * 7 + gy * 13) % 5) - 2) * 0.6;
      rx.moveTo(x + RK * 0.95 + j, y);
      rx.arc(x + j, y - j * 0.5, RK * 0.95 + j, 0, Math.PI * 2);
    }
    rx.fill();
    // tint: rim first (shifted up), then body on top
    const tint = (col) => { const t2 = makeCanvas(c.width, c.height), tx2 = t2.getContext('2d'); tx2.drawImage(rc, 0, 0); tx2.globalCompositeOperation = 'source-in'; tx2.fillStyle = col; tx2.fillRect(0, 0, c.width, c.height); return t2; };
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 0.55;
    ctx.drawImage(tint(acc), 0, -2);
    ctx.globalAlpha = 1;
    const body = makeCanvas(c.width, c.height), bx = body.getContext('2d');
    bx.drawImage(rc, 0, 0);
    bx.globalCompositeOperation = 'source-in';
    const rg2 = bx.createLinearGradient(0, 0, 0, c.height);
    rg2.addColorStop(0, '#1d2633');
    rg2.addColorStop(1, ter);
    bx.fillStyle = rg2;
    bx.fillRect(0, 0, c.width, c.height);
    bx.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 1400; i++) { bx.fillStyle = `rgba(255,255,255,${0.02 + (i % 5) / 120})`; bx.fillRect((i * 97.31) % c.width, (i * 61.73) % c.height, 1.2, 1.2); }
    ctx.drawImage(body, 0, 0);
    ctx.restore();
    // rim light along the seabed / shoreline
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath();
    for (let i = 0; i < NCOL; i++) (i ? ctx.lineTo : ctx.moveTo).call(ctx, i * COL, env.groundY[i] + 1);
    ctx.strokeStyle = acc + (this.biome.land ? '55' : '40');
    ctx.lineWidth = this.biome.land ? 5 : 3;
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = acc + '70';
    ctx.stroke();
    this.terrain = c;
    this.terrainScale = s;
  }

  // ---------- frame ----------
  render(alpha = 1, dt = 1 / 60) {
    const ctx = this.ctx, sim = this.sim;
    this.time += dt;
    const t = this.time;
    const dpr = this.dpr, s = this.scale;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    if (!sim) return;
    const env = sim.env, B = this.biome;
    const tx = dpr * (this.cssW / 2 - this.cam.x * s), ty = dpr * (this.cssH / 2 - this.cam.y * s);
    ctx.setTransform(dpr * s, 0, 0, dpr * s, tx, ty);

    // water gradient
    const [top, deep, acc] = this.pal;
    const wg = ctx.createLinearGradient(0, Math.max(0, env.surfaceY - 40), 0, H); // shore worlds: the sea starts at the waterline
    wg.addColorStop(0, `rgb(${top})`);
    wg.addColorStop(0.55, `rgb(${deep.map((v, i) => (v + top[i]) >> 2)})`);
    wg.addColorStop(1, `rgb(${deep})`);
    ctx.fillStyle = wg;
    ctx.fillRect(0, 0, W, H);

    // sky above the water line (land biomes, and a thin band in the open sea)
    const wt = env.waterTop, gy = env.groundY;
    if (B.land || env.surfaceY > 40) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(W, 0);
      for (let i = NCOL - 1; i >= 0; i--) ctx.lineTo(i * COL, Math.min(wt[i], gy[i]));
      ctx.closePath();
      const sky = B.sky || ['#020408', '#0a1a2a'];
      const sg = ctx.createLinearGradient(0, 0, 0, env.surfaceY + 300);
      sg.addColorStop(0, sky[0]);
      sg.addColorStop(1, sky[1]);
      ctx.fillStyle = sg;
      ctx.fill();
      if (B.night) {
        ctx.globalCompositeOperation = 'lighter';
        for (const [x, y, b] of this.stars) {
          const col = Math.min(NCOL - 1, (x / COL) | 0);
          if (y > Math.min(wt[col], gy[col]) - 10) continue;
          ctx.fillStyle = `rgba(200,220,255,${0.25 + 0.5 * b * (0.6 + 0.4 * Math.sin(t * (1 + b) + x))})`;
          ctx.fillRect(x, y, 1.6, 1.6);
        }
        const mg = ctx.createRadialGradient(780, 120, 0, 780, 120, 140);
        mg.addColorStop(0, 'rgba(230,240,255,0.95)');
        mg.addColorStop(0.18, 'rgba(200,220,255,0.5)');
        mg.addColorStop(0.2, 'rgba(160,190,255,0.12)');
        mg.addColorStop(1, 'rgba(100,140,255,0)');
        ctx.fillStyle = mg;
        ctx.fillRect(640, -20, 280, 280);
        ctx.globalCompositeOperation = 'source-over';
      }
    }

    ctx.globalCompositeOperation = 'lighter';
    // light rays
    if (this.q.rays && B.rays) {
      for (let i = 0; i < 6; i++) {
        const x0 = ((i * 190 + t * 9) % 1300) - 150;
        const w0 = 40 + (i % 3) * 25;
        const lg = ctx.createLinearGradient(0, env.surfaceY, 0, 900);
        const a = 0.07 + 0.04 * Math.sin(t * 0.4 + i * 2);
        lg.addColorStop(0, `rgba(${acc},${a})`);
        lg.addColorStop(1, `rgba(${acc},0)`);
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.moveTo(x0, env.surfaceY);
        ctx.lineTo(x0 + w0, env.surfaceY);
        ctx.lineTo(x0 + w0 + 260, 900);
        ctx.lineTo(x0 + 120, 900);
        ctx.closePath();
        ctx.fill();
      }
    }

    // plankton haze
    if (this.q.haze) {
      if (sim.tick !== this.hazeTick) {
        this.hazeTick = sim.tick;
        const d = this.hazeData.data, ref = Math.max(1, B.plankton ?? 16000);
        const hz = B.id === 'vents' ? [255, 150, 70] : [80, 255, 200];
        for (let i = 0; i < PCOLS * PROWS; i++) {
          const v = Math.min(1, env.plankton[i] / ref);
          d[i * 4] = hz[0]; d[i * 4 + 1] = hz[1]; d[i * 4 + 2] = hz[2];
          d[i * 4 + 3] = Math.round(v * v * 70);
        }
        this.haze.getContext('2d').putImageData(this.hazeData, 0, 0);
      }
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.haze, 0, 0, W, H);
    }

    // kelp
    if (this.kelp.length) {
      ctx.globalCompositeOperation = 'source-over';
      for (const k of this.kelp) {
        const base = gy[Math.min(NCOL - 1, (k.x / COL) | 0)];
        ctx.beginPath();
        ctx.moveTo(k.x, base);
        for (let j = 1; j <= 10; j++) {
          const yy = base - (k.h * j) / 10;
          ctx.lineTo(k.x + Math.sin(t * 0.8 + k.ph + j * 0.5) * j * 2.2, yy);
        }
        ctx.strokeStyle = 'rgba(40,110,60,0.55)';
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(150,255,140,0.25)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'lighter';
    }

    // patches (mats, moss, glowing fungus)
    for (const p of env.patches) {
      const f = p.amt / p.cap;
      const px = p.x / FP, py = p.y / FP, r = p.r / FP;
      const hue = p.vent ? 28 : p.glow ? 135 : p.land ? 95 : 160;
      const halo = haloSprite(hue);
      ctx.globalAlpha = 0.15 + 0.6 * f;
      for (let k = 0; k < 7; k++) {
        const a = k * 2.4 + p.x * 0.001;
        const rr = r * (0.3 + 0.12 * k) * (0.8 + 0.2 * Math.sin(t + k));
        const sz = r * (0.9 + 0.15 * k) * (p.glow ? 1.4 : 1);
        ctx.drawImage(halo, px + Math.cos(a) * rr * 0.9 - sz / 2, py + Math.sin(a) * rr * 0.35 - sz / 2, sz, sz);
      }
      ctx.globalAlpha = 1;
    }

    // vents + smoke
    if (env.vents.length) {
      if (this.q.fx && this.smoke.length < 70 * env.vents.length) {
        for (const v of env.vents) this.smoke.push({ x: v.x / FP + (Math.random() - 0.5) * 10, y: v.y / FP - 20, vx: (Math.random() - 0.5) * 6, life: 0 });
      }
      for (const sm of this.smoke) { sm.life += dt; sm.y -= dt * 40; sm.x += sm.vx * dt + Math.sin(t + sm.y * 0.02) * dt * 8; }
      this.smoke = this.smoke.filter((sm) => sm.life < 5);
      const hs = haloSprite(25);
      for (const sm of this.smoke) {
        const a = Math.max(0, 1 - sm.life / 5);
        ctx.globalAlpha = a * 0.5;
        const sz = 30 + sm.life * 30;
        ctx.drawImage(hs, sm.x - sz / 2, sm.y - sz / 2, sz, sz);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      for (const v of env.vents) {
        const x = v.x / FP, y = v.y / FP;
        ctx.beginPath();
        ctx.moveTo(x - 30, y + 20); ctx.lineTo(x - 12, y - 30); ctx.lineTo(x + 12, y - 30); ctx.lineTo(x + 30, y + 20);
        ctx.fillStyle = '#120806';
        ctx.fill();
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(haloSprite(30), x - 35, y - 60, 70, 70);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.globalCompositeOperation = 'lighter';
    }

    // terrain layer
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.terrain, 0, 0, W, H);

    // water surface shimmer
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath();
    let open = false;
    for (let i = 0; i < NCOL; i++) {
      if (wt[i] >= gy[i] - 1) { open = false; continue; }
      const y = wt[i] + Math.sin(t * 2 + i * 0.6) * 1.5;
      if (!open) { ctx.moveTo(i * COL, y); open = true; } else ctx.lineTo(i * COL, y);
    }
    ctx.strokeStyle = `rgba(${acc},0.45)`;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // carcasses
    for (const k of sim.corpses) {
      const x = k.x / FP, y = k.y / FP;
      if (k.big) { this.drawWhale(ctx, x, y, k.e, t); continue; }
      const a = Math.min(0.5, k.e / (k.M * 4000));
      ctx.globalAlpha = a;
      const sz = 8 + k.M * 2.2;
      ctx.drawImage(haloSprite(45), x - sz, y - sz, sz * 2, sz * 2);
    }
    ctx.globalAlpha = 1;

    this.drawCreatures(ctx, alpha, t);
    this.drawFx(ctx, dt);

    // marine snow (screen-space parallax)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    const cw = this.cssW, ch = this.cssH;
    for (const p of this.snow) {
      p.y += p.v * dt * (0.5 + p.layer * 0.4);
      p.w += dt;
      if (p.y > 1.02) Object.assign(p, this.newSnow(false));
      const par = 0.15 + p.layer * 0.35;
      let x = (p.x * cw - (this.cam.x - W / 2) * s * par + Math.sin(p.w) * 3) % cw; if (x < 0) x += cw;
      let y = (p.y * ch - (this.cam.y - H / 2) * s * par) % ch; if (y < 0) y += ch;
      const r = 0.6 + p.layer * 0.6;
      ctx.fillStyle = `rgba(200,230,255,${0.12 + p.layer * 0.12})`;
      ctx.fillRect(x, y, r, r);
    }

    // vignette
    ctx.globalCompositeOperation = 'source-over';
    if (!this.vignette) {
      const g = ctx.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.35, cw / 2, ch / 2, Math.max(cw, ch) * 0.75);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,0.55)');
      this.vignette = g;
    }
    ctx.fillStyle = this.vignette;
    ctx.fillRect(0, 0, cw, ch);
  }

  drawWhale(ctx, x, y, e, t) {
    const f = Math.min(1, e / 1500000);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.25 + 0.5 * f;
    ctx.drawImage(haloSprite(60), x - 160, y - 70, 320, 140);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = `rgba(235,228,200,${0.35 + 0.4 * f})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x - 130, y + 5);
    ctx.quadraticCurveTo(x, y - 20, x + 140, y);
    ctx.stroke();
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 11; i++) {
      const rx = x - 100 + i * 20, rh = 26 + Math.sin(i / 10 * Math.PI) * 30;
      ctx.beginPath();
      ctx.arc(rx, y - 8, rh, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(x + 150, y - 4, 22, 14, 0.2, 0, Math.PI * 2);
    ctx.stroke();
  }

  drawCreatures(ctx, alpha, t) {
    const sim = this.sim, dpr = this.dpr, s = this.scale;
    // Small screens show the whole world, which makes animals tiny: draw them bigger when zoomed out.
    const boost = Math.max(1, Math.min(2, 0.8 / s));
    this.boost = boost;
    const pxPerUnit = Math.min(3, Math.max(0.5, Math.round(s * dpr * boost * 4) / 4));
    const tx = dpr * (this.cssW / 2 - this.cam.x * s), ty = dpr * (this.cssH / 2 - this.cam.y * s);
    const cs = sim.creatures;
    const view = { x0: this.cam.x - this.cssW / 2 / s - 60, x1: this.cam.x + this.cssW / 2 / s + 60, y0: this.cam.y - this.cssH / 2 / s - 60, y1: this.cam.y + this.cssH / 2 / s + 60 };
    const pos = (c) => [(c.px + (c.x - c.px) * alpha) / FP, (c.py + (c.y - c.py) * alpha) / FP];

    // glow halos (additive)
    ctx.setTransform(dpr * s, 0, 0, dpr * s, tx, ty);
    ctx.globalCompositeOperation = 'lighter';
    for (const c of cs) {
      if (c.dead) continue;
      const g = c.g;
      if (!this.q.halos && g.glow === 0) continue;
      const [x, y] = pos(c);
      if (x < view.x0 || x > view.x1 || y < view.y0 || y > view.y1) continue;
      const hue = this.hues[c.sp];
      const base = g.radius * VIS * boost * (g.glow ? 2.4 + g.glow * 0.6 : 1.6);
      const pulse = g.glow ? 0.75 + 0.25 * Math.sin(t * 2 + c.id) : 1;
      ctx.globalAlpha = c.hidden ? 0.08 : (g.glow ? 0.35 + g.glow * 0.1 : 0.16) * pulse;
      ctx.drawImage(haloSprite((hue + (g.glow ? 50 : 0)) % 360), x - base, y - base, base * 2, base * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    // bodies
    for (const c of cs) {
      if (c.dead) continue;
      const [x, y] = pos(c);
      if (x < view.x0 || x > view.x1 || y < view.y0 || y > view.y1) continue;
      const g = c.g, hue = this.hues[c.sp];
      const sp = spriteFor(g, hue, pxPerUnit);
      const vx = c.vx, vy = c.vy;
      // facing follows horizontal motion (with hysteresis); pitch is clamped so nothing swims nose-up
      if (vx > 2) c.face = 1; else if (vx < -2) c.face = -1; else c.face = c.face || 1;
      const flip = c.face;
      const pitch = Math.max(-0.6, Math.min(0.6, Math.atan2(vy, Math.abs(vx) + 1)));
      c.pitch = (c.pitch ?? 0) + (pitch - (c.pitch ?? 0)) * 0.15;
      const ang = flip > 0 ? c.pitch : Math.PI - c.pitch;
      const speed = Math.sqrt(vx * vx + vy * vy);
      c.anim = ((c.anim ?? c.id * 0.37) + (0.04 + speed * 0.006)) % FRAMES;
      const fr = sp.frames[c.anim | 0];
      const young = Math.min(1, 0.55 + (0.45 * c.age) / g.maturity);
      const k = (young * boost / sp.scale) * s * dpr;
      const cos = Math.cos(ang) * k, sin = Math.sin(ang) * k;
      ctx.setTransform(cos, sin, -sin * flip, cos * flip, tx + x * s * dpr, ty + y * s * dpr);
      ctx.globalAlpha = c.hidden ? 0.4 : c.strand > 0 && (this.time * 6) % 2 < 1 ? 0.6 : 1;
      ctx.drawImage(fr, -sp.ox, -sp.oy);
    }
    ctx.globalAlpha = 1;
    ctx.setTransform(dpr * s, 0, 0, dpr * s, tx, ty);

    // player markers + selection
    if (this.highlight >= 0 && this.cam.zoom < 2.2) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `hsla(${this.hues[this.highlight]},100%,80%,0.8)`;
      for (const c of cs) {
        if (c.sp !== this.highlight || c.dead) continue;
        const [x, y] = pos(c);
        ctx.fillRect(x - 2 / s, y - c.g.radius * VIS * boost - 6 / s, 4 / s, 4 / s);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    const sel = this.selected;
    if (sel && !sel.dead) {
      const [x, y] = pos(sel);
      const r = sel.g.radius * VIS * boost + 10;
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 1.5 / this.cam.zoom;
      ctx.setLineDash([4 / this.cam.zoom, 4 / this.cam.zoom]);
      ctx.beginPath();
      ctx.arc(x, y, r + Math.sin(t * 4) * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      if (sel.tgt && !sel.tgt.dead) {
        ctx.strokeStyle = sel.act === 1 ? 'rgba(120,200,255,0.5)' : 'rgba(255,120,120,0.6)';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(sel.tgt.x / FP, sel.tgt.y / FP);
        ctx.stroke();
      }
    }
  }

  drawFx(ctx, dt) {
    const sim = this.sim;
    if (sim.fx && sim.fx.length) {
      for (const e of sim.fx) if (this.fx.length < this.q.fx) this.fx.push({ ...e, life: 0 });
      sim.fx.length = 0;
    }
    if (!this.fx.length) return;
    ctx.globalCompositeOperation = 'lighter';
    for (const f of this.fx) {
      f.life += dt;
      const k = f.life / (f.type === 'kill' ? 0.9 : 1.2);
      if (k >= 1) continue;
      const x = f.x / FP, y = f.y / FP;
      const hue = f.type === 'kill' ? 0 : f.type === 'birth' ? 150 : 200;
      ctx.globalAlpha = (1 - k) * (f.type === 'birth' ? 0.5 : 0.8);
      const sz = (f.type === 'kill' ? 20 : 14) + k * 30;
      ctx.drawImage(haloSprite(hue), x - sz / 2, y - sz / 2, sz, sz);
    }
    ctx.globalAlpha = 1;
    this.fx = this.fx.filter((f) => f.life < 1.2);
    ctx.globalCompositeOperation = 'source-over';
  }

  /** Nearest creature to a screen point, or null. */
  pick(sx, sy) {
    if (!this.sim) return null;
    const [wx, wy] = this.screenToWorld(sx, sy);
    let best = null, bd = 1e9;
    for (const c of this.sim.creatures) {
      if (c.dead) continue;
      const dx = c.x / FP - wx, dy = c.y / FP - wy;
      const d = dx * dx + dy * dy;
      const r = c.g.radius * VIS + 22 / this.cam.zoom;
      if (d < r * r && d < bd) { bd = d; best = c; }
    }
    return best;
  }

  dispose() { clearSprites(); }
}
