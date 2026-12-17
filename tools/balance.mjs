// Balance harness: run a world over several seeds and summarise every species.
import { Sim, TPS } from '../src/sim/sim.js';
import { BOTS, bot } from '../src/data/bots.js';

export function summarise(sim) {
  const out = [];
  for (const sp of sim.species) {
    const d = [0, 0, 0, 0, 0, 0]; let births = 0, avg = 0, food = { pl: 0, pa: 0, co: 0, pr: 0 };
    for (const r of sim.history) { const x = r.sp[sp.idx]; x.d.forEach((v, j) => (d[j] += v)); births += x.births; avg += x.pop; for (const k in food) food[k] += x.food[k]; }
    out.push({ name: sp.def.name, final: sp.pop, avg: Math.round(avg / sim.history.length), peak: sp.peak, ext: sp.extinctAt < 0 ? '-' : (sp.extinctAt / TPS) | 0, births, starve: d[1], eaten: d[2], old: d[3], strand: d[4], heat: d[5], food });
  }
  return out;
}

export function runMany(biome, species, seeds, duration) {
  return seeds.map((seed) => new Sim({ biome, species, seed, duration }).runToEnd());
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const ids = (process.argv[2] || Object.keys(BOTS).slice(0, 10).join(',')).split(',');
  const n = +(process.argv[3] || 4);
  const biome = { id: 'test', light: [100, 25], ground: [[0, 1480], [300, 1540], [700, 1500], [1000, 1550]], rockCount: 8, patches: [{ x: 120 }, { x: 380 }, { x: 620 }, { x: 880 }], duration: 3600 };
  const species = ids.map((id) => bot(id));
  const sims = runMany(biome, species, Array.from({ length: n }, (_, i) => 1000 + i), 3600);
  const t0 = Date.now();
  console.log('species'.padEnd(14), 'final(avg over seeds)', 'avgPop', 'ext(s)');
  const km = species.map(() => new Array(species.length).fill(0));
  sims.forEach((sim) => sim.killsBy.forEach((row, i) => row.forEach((v, j) => (km[i][j] += v))));
  species.forEach((s, i) => { if (km[i].some((v) => v)) console.log('  kills by', s.name.padEnd(12), km[i].map((v) => String(Math.round(v / n)).padStart(3)).join(' ')); });
  species.forEach((s, i) => {
    const rows = sims.map((sim) => summarise(sim)[i]);
    const f = rows.map((r) => r.final);
    const mean = (a) => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(0);
    console.log(s.name.padEnd(14), f.join(',').padEnd(22), mean(rows.map((r) => r.avg)).padStart(5), rows.map((r) => r.ext).join(',').padEnd(18),
      'st', mean(rows.map((r) => r.starve)), 'ea', mean(rows.map((r) => r.eaten)), 'old', mean(rows.map((r) => r.old)), 'b', mean(rows.map((r) => r.births)));
  });
}
