// Greedy head-count tuner: finds bot counts that let the most species coexist in each biome.
import { Sim } from '../src/sim/sim.js';
import { BIOMES, ARENAS, biomeById } from '../src/data/biomes.js';
import { blankSpecies } from '../src/sim/species.js';

const seeds = [1, 2, 3];
function fitness(b, roster) {
  let f = 0;
  for (const seed of seeds) {
    const sim = new Sim({ biome: b, species: [{ ...blankSpecies(), name: 'P', count: 24 }, ...roster], seed, duration: 3600 }).runToEnd();
    for (let i = 1; i < sim.n; i++) f += sim.species[i].pop > 0 ? 1 : (sim.species[i].extinctAt / sim.duration) * 0.6;
  }
  return f / seeds.length;
}
const only = process.argv[2];
const targets = process.argv[3] === 'arenas' ? ARENAS.map((a) => ({ ...biomeById(a.biome), id: a.id, bots: a.bots })) : BIOMES;
for (const b of targets) {
  if (only && only !== 'all' && b.id !== only) continue;
  const roster = b.bots();
  let best = fitness(b, roster);
  for (let pass = 0; pass < 2; pass++) {
    for (const r of roster) {
      const orig = r.count;
      for (const m of [0.5, 0.75, 1.5, 2]) {
        r.count = Math.max(1, Math.round(orig * m));
        const f = fitness(b, roster);
        if (f > best + 0.05) { best = f; break; }
        r.count = orig;
      }
    }
  }
  console.log(b.id.padEnd(14), best.toFixed(2), '/', roster.length, ' ', roster.map((r) => `bot('${r.id}', ${r.count})`).join(', '));
}
