// Scoring + causal event analysis. Pure functions over a finished (or running) Sim.
import { TPS } from './sim.js';

export const fmtTime = (ticks) => {
  const s = Math.floor(ticks / TPS);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Total energy each species has drawn from each other species (prey + carcasses). */
function webShares(sim) {
  const n = sim.n, totals = new Array(n).fill(0);
  for (const r of sim.history) r.sp.forEach((x, i) => (totals[i] += x.food.pl + x.food.pa + x.food.co + x.food.pr));
  return { totals, from: sim.foodFrom };
}

export function dependents(sim, idx) {
  const { totals, from } = webShares(sim);
  const out = [];
  for (let j = 0; j < sim.n; j++) {
    if (j === idx || totals[j] <= 0) continue;
    const share = from[j][idx] / totals[j];
    if (share >= 0.1) out.push({ idx: j, share });
  }
  return out;
}

export function score(sim, idx) {
  const H = sim.history, n = sim.n;
  const total = Math.max(1, sim.duration);
  const sp = sim.species[idx];
  const alive = sp.extinctAt < 0 ? sim.tick : sp.extinctAt;
  const survival = Math.min(1, alive / total);
  let mine = 0, all = 0;
  for (const r of H) { mine += r.sp[idx].bio; for (const x of r.sp) all += x.bio; }
  const share = all > 0 ? mine / all : 0;
  const ratio = share * n;
  const deps = dependents(sim, idx);
  // balance: how much of the run the other species spent present (residents can drift back in,
  // so a time average rewards a world that never collapsed, not one that was refilled)
  let present = 0, samples = 0;
  for (const r of H) { samples++; for (let j = 0; j < n; j++) if (j !== idx && r.sp[j].pop > 1) present++; }
  const othersAlive = samples ? present / samples : 0;
  const parts = {
    survival: Math.round(250 * survival),
    biomass: Math.round(400 * Math.min(1, ratio / 2.5)),
    web: Math.min(200, deps.length * 70),
    balance: n > 1 ? Math.round((150 * othersAlive) / (n - 1)) : 150,
  };
  // An extinct species only earns the other parts for the share of the run it was actually there.
  if (survival < 1) for (const k of ['biomass', 'web', 'balance']) parts[k] = Math.round(parts[k] * survival);
  return { total: parts.survival + parts.biomass + parts.web + parts.balance, parts, share, deps, survival };
}

const DIET_STARVE = {
  filter: 'plankton ran out. Too many mouths for the light-fed water',
  grazer: 'the food patches were stripped bare',
  scavenger: 'there were not enough carcasses to go round',
  hunter: 'it could not catch enough prey',
};

function windowSum(sim, idx, t0, t1) {
  const d = [0, 0, 0, 0, 0, 0], eatenBy = {};
  let births = 0;
  for (const r of sim.history) {
    if (r.t < t0 || r.t > t1) continue;
    const x = r.sp[idx];
    x.d.forEach((v, j) => (d[j] += v));
    births += x.births;
    for (const k in x.eatenBy) eatenBy[k] = (eatenBy[k] || 0) + x.eatenBy[k];
  }
  return { d, eatenBy, births };
}

function popAt(sim, idx, t) {
  let best = sim.history[0];
  for (const r of sim.history) { if (r.t <= t) best = r; else break; }
  return best ? best.sp[idx].pop : 0;
}

/** Explain why species `idx` declined in the window ending at tick t. */
export function explainDecline(sim, idx, t) {
  const sp = sim.species[idx];
  const t0 = Math.max(0, t - 30 * TPS);
  const w = windowSum(sim, idx, t0, t);
  const [, starve, eaten, old, strand, heat] = w.d;
  const total = starve + eaten + old + strand + heat;
  if (!total) return { cause: 'unknown', text: 'it simply faded away' };
  const top = Math.max(starve, eaten, old, strand, heat);
  const name = (j) => sim.species[j].def.name;
  if (top === eaten) {
    const [k] = Object.entries(w.eatenBy).sort((a, b) => b[1] - a[1])[0] || [];
    const pred = k != null ? +k : -1;
    let extra = '';
    if (pred >= 0) {
      const before = popAt(sim, pred, t0), now = popAt(sim, pred, t);
      if (now >= before * 1.6 && now >= 6) extra = ` after ${name(pred)} numbers boomed (${before} → ${now})`;
    }
    return { cause: 'eaten', by: pred, text: pred >= 0 ? `eaten by ${name(pred)}${extra}` : 'eaten' };
  }
  if (top === starve) {
    if (sp.def.diet === 'hunter') {
      // main prey: largest food source
      const row = sim.foodFrom[idx];
      let prey = -1, best = 0;
      row.forEach((v, j) => { if (v > best) { best = v; prey = j; } });
      if (prey >= 0) {
        const ps = sim.species[prey];
        if (ps.extinctAt >= 0 && ps.extinctAt <= t) return { cause: 'prey_gone', prey, text: `starved after its prey (${name(prey)}) went extinct at ${fmtTime(ps.extinctAt)}` };
        const before = popAt(sim, prey, t0 - 20 * TPS), now = popAt(sim, prey, t);
        if (now * 2 <= before) return { cause: 'prey_crash', prey, text: `starved after its prey (${name(prey)}) collapsed from ${before} to ${now}` };
        return { cause: 'starve', text: `starved. ${name(prey)} was too hard to catch` };
      }
      return { cause: 'starve', text: 'starved. Nothing it could catch was in range' };
    }
    if (sp.def.diet === 'scavenger') return { cause: 'starve', text: `starved because ${DIET_STARVE.scavenger}` };
    const peak = sp.peak;
    return { cause: 'starve', text: `starved because ${DIET_STARVE[sp.def.diet]}${peak > 40 ? ` (it had boomed to ${peak})` : ''}` };
  }
  if (top === old) return { cause: 'old', text: w.births ? 'died of old age faster than it could breed' : 'an ageing population with no births. Nobody had the energy to breed' };
  if (top === strand) return { cause: 'strand', text: 'stranded on dry ground as the tide fell' };
  return { cause: 'heat', text: 'boiled by the hydrothermal vents' };
}

/** Scan history and produce a list of notable events. */
export function events(sim, upTo = Infinity) {
  const out = [];
  const H = sim.history;
  for (const sp of sim.species) {
    const i = sp.idx;
    let peak = 0, peakT = 0, crashed = false, lastBoom = -1e9;
    for (let k = 0; k < H.length; k++) {
      const r = H[k];
      if (r.t > upTo) break;
      const p = r.sp[i].pop;
      if (p > peak) { peak = p; peakT = r.t; crashed = false; }
      // boom: doubled within 15 s
      const back = H[Math.max(0, k - 15)].sp[i].pop;
      if (p >= 20 && p >= back * 2 && r.t - lastBoom > 40 * TPS) {
        out.push({ t: r.t, sp: i, kind: 'boom', text: `${sp.def.name} boomed: ${back} → ${p}` });
        lastBoom = r.t;
      }
      if (!crashed && peak >= 12 && p > 0 && p * 2 <= peak && r.t - peakT <= 40 * TPS) {
        const why = explainDecline(sim, i, r.t);
        out.push({ t: r.t, sp: i, kind: 'crash', cause: why.cause, text: `${sp.def.name} crashed (${peak} → ${p}): ${why.text}` });
        crashed = true;
      }
      if (p === 0 && k > 0 && H[k - 1].sp[i].pop > 0) {
        const why = explainDecline(sim, i, r.t);
        out.push({ t: r.t, sp: i, kind: 'extinct', cause: why.cause, text: `${sp.def.name} ${sp.immigrant ? 'died out here' : 'went extinct'}: ${why.text}` });
        if (!sp.immigrant) break;
        peak = 0; crashed = true;
      }
      if (r.sp[i].imm > 0 && k > 0 && H[k - 1].sp[i].pop <= 1) {
        out.push({ t: r.t, sp: i, kind: 'return', text: `${sp.def.name}: ${r.sp[i].imm} drifted in from open water` });
        peak = p; peakT = r.t; crashed = true;
      }
    }
  }
  out.sort((a, b) => a.t - b.t || a.sp - b.sp);
  return out;
}

/** Summary of a species' run for the results screen. */
export function speciesReport(sim, idx) {
  const sp = sim.species[idx];
  const d = [0, 0, 0, 0, 0, 0]; let births = 0;
  const food = { pl: 0, pa: 0, co: 0, pr: 0 };
  for (const r of sim.history) { const x = r.sp[idx]; x.d.forEach((v, j) => (d[j] += v)); births += x.births; for (const k in food) food[k] += x.food[k]; }
  const preyOf = sim.foodFrom[idx].map((v, j) => ({ j, v })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  const eatenBy = sim.killsBy.map((row, j) => ({ j, v: row[idx] })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  return { name: sp.def.name, final: sp.pop, peak: sp.peak, extinctAt: sp.extinctAt, births, deaths: d, food, preyOf, eatenBy };
}

/** Lessons for the field journal, derived from what happened to the player's species. */
export function insights(sim, idx) {
  const out = [];
  const sp = sim.species[idx];
  const ev = events(sim).filter((e) => e.sp === idx);
  const ext = ev.find((e) => e.kind === 'extinct');
  if (ext && (ext.cause === 'prey_gone' || ext.cause === 'prey_crash')) out.push('overhunt');
  if (ext && ext.cause === 'old') out.push('ageing');
  if (ext && ext.cause === 'strand') out.push('stranded');
  if (ext && ext.cause === 'heat') out.push('vents');
  if (ev.some((e) => e.kind === 'boom') && ev.some((e) => e.kind === 'crash' && e.cause === 'starve')) out.push('boombust');
  if (ev.some((e) => e.cause === 'eaten')) out.push('predation');
  if (dependents(sim, idx).length >= 2) out.push('keystone');
  if (!ext && sp.pop > 0 && score(sim, idx).share > 0.3) out.push('dominant');
  return out;
}
