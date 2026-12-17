// Sanity check: every biome runs, bots mostly persist, creature counts stay in budget.
import { Sim } from '../src/sim/sim.js';
import { BIOMES, ARENAS, biomeById } from '../src/data/biomes.js';
import { blankSpecies } from '../src/sim/species.js';
import { score } from '../src/sim/analysis.js';

const seeds = [1, 2, 3];
const list = process.argv[2] === 'arenas' ? ARENAS.map((a) => ({ ...biomeById(a.biome), id: a.id, bots: a.bots })) : BIOMES;
for (const b of list) {
  const t0 = Date.now();
  let maxN = 0, sumN = 0, samples = 0;
  const alive = [], scores = [];
  for (const seed of seeds) {
    const player = { ...blankSpecies(), name: 'Player', count: 24 };
    const sim = new Sim({ biome: b, species: [player, ...b.bots()], seed, duration: 3600 });
    while (!sim.done()) { sim.step(); if (sim.tick % 100 === 0) { const n = sim.creatures.length; maxN = Math.max(maxN, n); sumN += n; samples++; } }
    alive.push(sim.species.map((s) => (s.pop > 0 ? '█' : '·')).join(''));
    scores.push(score(sim, 0).total);
  }
  console.log(b.id.padEnd(14), 'alive', alive.join(' '), ' avgN', (sumN / samples) | 0, 'maxN', maxN, ' playerScore', scores.join(','), ` ${((Date.now() - t0) / seeds.length) | 0}ms/run`);
}
