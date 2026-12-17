// Reproduces exactly what the game builds for each campaign level and arena (seed, roster, ghosts,
// player count) with the default starter species, and reports who is alive at the end.
import { Sim } from '../src/sim/sim.js';
import { BIOMES, ARENAS, biomeById } from '../src/data/biomes.js';
import { GHOSTS } from '../src/data/journal.js';
import { blankSpecies, sanitizeSpecies } from '../src/sim/species.js';
import { score } from '../src/sim/analysis.js';

export function playerFrom(draft) {
  const p = { ...sanitizeSpecies(draft) };
  const M = 2 + p.traits.size * 2;
  const base = { filter: 40, grazer: 28, hunter: 8, scavenger: 14 }[p.diet];
  p.count = Math.max(4, Math.round((base * 6) / (M + 4)));
  return p;
}
export function sessions() {
  const out = BIOMES.map((b, i) => ({ id: b.id, biome: b, bots: b.bots(), seed: 7000 + i * 101 }));
  for (const a of ARENAS) out.push({ id: a.id, biome: biomeById(a.biome), bots: [...a.bots(), ...(GHOSTS[a.id] ? [{ ...GHOSTS[a.id], ghost: true }] : [])], seed: a.seed });
  return out;
}
export function runSession(s, draft) {
  const species = [playerFrom(draft), ...s.bots];
  const sim = new Sim({ biome: s.biome, species, seed: s.seed, duration: 3600 });
  while (!sim.done()) sim.step();
  return sim;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const draft = { ...blankSpecies(), name: 'Firstlight' };
  const only = process.argv[2];
  for (const s of sessions()) {
    if (only && !s.id.startsWith(only)) continue;
    const sim = runSession(s, draft);
    const pres = sim.species.map((_, j) => Math.round((100 * sim.history.filter((r) => r.sp[j].pop > 1).length) / sim.history.length));
    const imm = sim.species.map((_, j) => sim.history.reduce((a, r) => a + r.sp[j].imm, 0));
    const pops = sim.species.map((x, j) => `${x.def.name.slice(0, 9)}:${x.pop}(${pres[j]}%${imm[j] ? ' +' + imm[j] : ''})`).join(' ');
    console.log(s.id.padEnd(14), String(score(sim, 0).total).padStart(4), pops);
  }
}
