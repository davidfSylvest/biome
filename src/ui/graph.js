// Population graph (canvas). Player line is bold; supports a playhead for replay scrubbing.
import { TPS } from '../sim/sim.js';

export function drawGraph(canvas, history, species, hues, opts = {}) {
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth || 300, h = canvas.clientHeight || 150;
  if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (!history.length) return;
  const n = species.length;
  const metric = opts.metric || 'pop';
  let max = 4;
  for (const r of history) for (let i = 0; i < n; i++) max = Math.max(max, r.sp[i][metric]);
  const dur = opts.duration || history[history.length - 1].t || 1;
  const padL = opts.compact ? 0 : 26, padB = opts.compact ? 0 : 16, padT = 4;
  const gw = w - padL - 2, gh = h - padB - padT;
  const X = (t) => padL + (t / dur) * gw;
  const Y = (v) => padT + gh - (v / max) * gh;
  if (!opts.compact) {
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.font = '10px system-ui';
    ctx.lineWidth = 1;
    for (let k = 0; k <= 4; k++) {
      const v = Math.round((max * k) / 4), y = Y(v);
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w, y); ctx.stroke();
      ctx.fillText(String(v), 0, y + 3);
    }
    const secs = dur / TPS;
    for (let s = 0; s <= secs; s += 60) ctx.fillText(`${s / 60}:00`, Math.min(w - 26, X(s * TPS) - 8), h - 3);
  }
  const order = [...Array(n).keys()].sort((a, b) => (a === opts.player ? 1 : b === opts.player ? -1 : 0));
  for (const i of order) {
    const mine = i === opts.player;
    ctx.beginPath();
    history.forEach((r, k) => { const x = X(r.t), y = Y(r.sp[i][metric]); k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.strokeStyle = `hsla(${hues[i]},95%,${mine ? 70 : 58}%,${mine ? 1 : opts.highlight != null && opts.highlight !== i ? 0.25 : 0.75})`;
    ctx.lineWidth = mine ? 2.6 : 1.3;
    if (mine) { ctx.shadowColor = `hsl(${hues[i]},100%,60%)`; ctx.shadowBlur = 8; }
    ctx.stroke();
    ctx.shadowBlur = 0;
  }
  if (opts.events) {
    for (const e of opts.events) {
      if (e.sp !== opts.player || e.kind === 'boom') continue;
      ctx.fillStyle = e.kind === 'extinct' ? '#ff5f7e' : '#ffb35c';
      ctx.beginPath(); ctx.arc(X(e.t), padT + 4, 3, 0, 6.283); ctx.fill();
    }
  }
  if (opts.playhead != null) {
    const x = X(opts.playhead);
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + gh); ctx.stroke();
  }
}
