// Hero render of a single species: used by the designer (live) and species cards (static thumbnails).
import { drawCreature, bodyDims, glowDot } from './creature.js';
import { derive } from '../sim/species.js';

export class Preview {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.t = 0;
    this.spec = null;
    this.bubbles = Array.from({ length: 24 }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 1.6 + 0.4, v: Math.random() * 0.06 + 0.02 }));
    this.running = false;
  }
  set(spec) { this.spec = spec; }
  start() {
    if (this.running) return;
    this.running = true;
    let last = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.draw(dt);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }
  stop() { this.running = false; cancelAnimationFrame(this.raf); }

  draw(dt) {
    const c = this.canvas, ctx = this.ctx;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    this.t += dt;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!this.spec) return;
    const s = this.spec, g = derive(s.traits, s.diet);
    // backdrop glow
    ctx.globalCompositeOperation = 'lighter';
    const bg = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.55);
    bg.addColorStop(0, `hsla(${s.hue},90%,50%,${0.12 + g.glow * 0.03})`);
    bg.addColorStop(1, 'hsla(0,0%,0%,0)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    for (const b of this.bubbles) {
      b.y -= b.v * dt;
      if (b.y < -0.05) { b.y = 1.05; b.x = Math.random(); }
      ctx.fillStyle = `rgba(180,230,255,${0.15 + b.r * 0.08})`;
      ctx.beginPath(); ctx.arc(b.x * w, b.y * h, b.r, 0, 6.283); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    const { L, H } = bodyDims(g);
    const fit = Math.min((w * 0.55) / L, (h * 0.5) / Math.max(H * 2.4, L * 0.45));
    ctx.save();
    ctx.translate(w / 2 + Math.sin(this.t * 0.6) * 8, h / 2 + Math.sin(this.t * 0.9) * 6);
    ctx.rotate(Math.sin(this.t * 0.5) * 0.06);
    ctx.scale(fit, fit);
    drawCreature(ctx, g, s.hue, this.t * (3 + g.speed * 0.8), { glowBoost: 1.2, lw: Math.min(1, 4 / fit) });
    ctx.restore();
  }
}

/** Static thumbnail canvas for a species card. */
export function thumb(spec, w = 64, h = 44) {
  const c = document.createElement('canvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = w * dpr; c.height = h * dpr;
  c.style.width = w + 'px'; c.style.height = h + 'px';
  const ctx = c.getContext('2d');
  const g = derive(spec.traits, spec.diet);
  const { L, H } = bodyDims(g);
  ctx.scale(dpr, dpr);
  ctx.globalCompositeOperation = 'lighter';
  glowDot(ctx, w / 2, h / 2, Math.min(w, h) / 5, spec.hue, 0.35);
  ctx.globalCompositeOperation = 'source-over';
  const fit = Math.min((w * 0.62) / L, (h * 0.6) / Math.max(H * 2.4, L * 0.45));
  ctx.translate(w / 2 + 4, h / 2);
  ctx.scale(fit, fit);
  drawCreature(ctx, g, spec.hue, 1.2, { detail: 1 });
  return c;
}
