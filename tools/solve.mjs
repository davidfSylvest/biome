// Playability check: for each campaign level, random-search designs that use ONLY the tools a
// player has unlocked by then. Reports how the starter build does, the share of random builds
// that survive, and the best build found. A level nobody can survive is a broken level.
import { BIOMES, unlocksFor } from '../src/data/biomes.js';
import { blankSpecies, TRAIT_MAX, TRAIT_COST, BUDGET, DEPTHS } from '../src/sim/species.js';
import { Rng } from '../src/sim/rng.js';
import { score } from '../src/sim/analysis.js';
import { sessions, runSession } from './gamecheck.mjs';

const N = +(process.argv[3] || 24);
const only = process.argv[2] && process.argv[2] !== 'all' ? process.argv[2] : null;

function randomDesign(rng, u) {
  const d = { ...blankSpecies(), name: 'Probe' };
  d.diet = u.diets[rng.int(u.diets.length)];
  d.depth = DEPTHS[rng.int(DEPTHS.length)];
  const t = {}; for (const k of Object.keys(d.traits)) t[k] = 0;
  let left = BUDGET;
  for (let i = 0; i < 60 && left > 0; i++) {
    const k = u.traits[rng.int(u.traits.length)], c = TRAIT_COST[k] || 1;
    if (t[k] < TRAIT_MAX[k] && c <= left) { t[k]++; left -= c; }
  }
  d.traits = t;
  d.rules = [];
  const nr = rng.int(u.slots + 1);
  for (let i = 0; i < nr; i++) d.rules.push({ c: u.conds[rng.int(u.conds.length)], a: u.acts[rng.int(u.acts.length)] });
  d.mutation = 1;
  return d;
}
function starter(u) {
  const d = { ...blankSpecies(), name: 'Firstlight' };
  for (const k of Object.keys(d.traits)) if (!u.traits.includes(k)) d.traits[k] = 0;
  d.rules = d.rules.filter((r) => u.conds.includes(r.c) && u.acts.includes(r.a));
  return d;
}
const desc = (d) => `${d.diet}/${d.depth} ${Object.entries(d.traits).filter(([, v]) => v).map(([k, v]) => k.slice(0, 3) + v).join(' ')} | ${d.rules.map((r) => r.c + '→' + r.a).join(', ')}`;

const all = sessions();
BIOMES.forEach((b, i) => {
  if (only && b.id !== only) return;
  const u = unlocksFor(BIOMES.slice(0, i).map((x) => x.id));
  const s = all.find((x) => x.id === b.id);
  const rng = new Rng(1234 + i);
  const st = starter(u), sSim = runSession(s, st), sSc = score(sSim, 0).total, sAlive = sSim.species[0].pop > 0;
  let surv = 0, best = null, bestSc = -1, star2 = 0, star3 = 0;
  for (let k = 0; k < N; k++) {
    const d = randomDesign(rng, u);
    const sim = runSession(s, d), sc = score(sim, 0).total, alive = sim.species[0].pop > 0;
    if (alive) { surv++; if (sc >= b.stars[0]) star2++; if (sc >= b.stars[1]) star3++; }
    if (alive && sc > bestSc) { bestSc = sc; best = d; }
  }
  console.log(`${String(i + 1).padStart(2)} ${b.id.padEnd(10)} starter ${sAlive ? 'LIVES' : 'dies '} ${String(sSc).padStart(3)} | random survive ${surv}/${N} ★★${star2} ★★★${star3} | best ${bestSc} ${best ? desc(best) : '-'}`);
});
