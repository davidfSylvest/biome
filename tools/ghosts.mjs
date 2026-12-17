// Search a strong ghost rival for each arena: random designs with every tool unlocked, scored by how
// well the GHOST does (as the player would be scored) in the arena with the starter player present.
// Prints a ready-to-paste GHOSTS entry. Usage: node tools/ghosts.mjs [arena] [N]
import { ARENAS, biomeById, FULL_UNLOCKS } from '../src/data/biomes.js';
import { GHOSTS } from '../src/data/journal.js';
import { blankSpecies, TRAIT_MAX, TRAIT_COST, BUDGET, DEPTHS } from '../src/sim/species.js';
import { Rng } from '../src/sim/rng.js';
import { score } from '../src/sim/analysis.js';
import { Sim } from '../src/sim/sim.js';
import { playerFrom } from './gamecheck.mjs';

const only = process.argv[2] && process.argv[2] !== 'all' ? process.argv[2] : null;
const N = +(process.argv[3] || 30);
const u = FULL_UNLOCKS;
function design(rng) {
  const d = { ...blankSpecies() };
  d.diet = u.diets[rng.int(u.diets.length)];
  d.depth = DEPTHS[rng.int(DEPTHS.length)];
  const t = {}; for (const k of Object.keys(d.traits)) t[k] = 0;
  let left = BUDGET;
  for (let i = 0; i < 80 && left > 0; i++) { const k = u.traits[rng.int(u.traits.length)], c = TRAIT_COST[k] || 1; if (t[k] < TRAIT_MAX[k] && c <= left) { t[k]++; left -= c; } }
  d.traits = t;
  d.rules = [];
  for (let i = rng.int(4); i > 0; i--) d.rules.push({ c: u.conds[rng.int(u.conds.length)], a: u.acts[rng.int(u.acts.length)] });
  d.mutation = 0;
  return d;
}
function evalGhost(a, g, seeds) {
  let tot = 0, alive = 0;
  for (const seed of seeds) {
    const ghost = { ...playerFrom(g), name: g.name, hue: g.hue, ghost: true, mutation: 0 };
    const species = [playerFrom({ ...blankSpecies(), name: 'Starter' }), ...a.bots(), ghost];
    const sim = new Sim({ biome: biomeById(a.biome), species, seed, duration: 3600 });
    while (!sim.done()) sim.step();
    const gi = species.length - 1;
    tot += score(sim, gi).total; if (sim.species[gi].pop > 0) alive++;
  }
  return { avg: Math.round(tot / seeds.length), alive };
}
for (const a of ARENAS) {
  if (only && a.id !== only) continue;
  const seeds = [a.seed, a.seed + 1];
  const cur = GHOSTS[a.id];
  const base = evalGhost(a, cur, seeds);
  let best = { ...cur }, bestR = base;
  const rng = new Rng(hashCode(a.id));
  for (let k = 0; k < N; k++) {
    const d = { ...design(rng), name: cur.name, hue: cur.hue };
    const r = evalGhost(a, d, seeds);
    if (r.alive > bestR.alive || (r.alive === bestR.alive && r.avg > bestR.avg)) { best = d; bestR = r; }
  }
  console.log(`// ${a.id}: current ${base.avg} (alive ${base.alive}/2) → best ${bestR.avg} (alive ${bestR.alive}/2)`);
  console.log(`  '${a.id}': ${JSON.stringify({ name: best.name, hue: best.hue, diet: best.diet, depth: best.depth, mutation: 0, traits: best.traits, rules: best.rules })},`);
}
function hashCode(s) { let h = 7; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; }
