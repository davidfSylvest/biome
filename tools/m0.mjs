// Milestone 0: prove the depth before any art.
// 3 traits (size, speed, armour) · 5 rule types (flee, hunt, school, feed, rest) · 10 bot species.
// Pass test: changing ONE trait produces a result that is surprising but explainable, and
// the effect is larger than seed noise.
import { Sim, TPS } from '../src/sim/sim.js';
import { score, events } from '../src/sim/analysis.js';

const SEEDS = +(process.env.SEEDS || 12);
const FIXED = { sense: 2, breed: 3, lifespan: 1, glow: 0, amphib: 0 };
const R = (c, a) => ({ c, a });
const core = (name, diet, depth, size, speed, armour, rules, count) => ({
  name, diet, depth, hue: 0, mutation: 0, count,
  traits: { size, speed, armour, ...FIXED }, rules,
});

// Ten bots. Only size/speed/armour differ; rules use only flee/hunt/school/feed/rest.
export const CORE_BOTS = [
  core('Krill', 'filter', 'surface', 0, 3, 0, [R('predator_near', 'flee')], 45),
  core('Lantern', 'filter', 'twilight', 1, 2, 0, [R('predator_near', 'school')], 32),
  core('Drifter', 'filter', 'deep', 3, 1, 3, [R('crowded', 'feed')], 14),
  core('Mossback', 'grazer', 'floor', 2, 0, 4, [], 18),
  core('Nibbler', 'grazer', 'floor', 1, 3, 0, [R('predator_near', 'flee')], 22),
  core('Pike', 'hunter', 'surface', 2, 4, 0, [R('full', 'rest')], 6),
  core('Eel', 'hunter', 'twilight', 2, 3, 1, [R('full', 'rest'), R('hungry', 'hunt')], 5),
  core('Brute', 'hunter', 'deep', 4, 1, 2, [R('hungry', 'hunt')], 4),
  core('Worm', 'scavenger', 'floor', 1, 2, 0, [R('predator_near', 'flee')], 12),
  core('Hag', 'scavenger', 'floor', 3, 1, 2, [R('full', 'rest')], 8),
];

export const M0_BIOME = {
  id: 'm0', name: 'Milestone 0 test sea', light: [100, 25],
  ground: [[0, 1480], [300, 1540], [700, 1500], [1000, 1550]], rockCount: 8,
  patches: [{ x: 120 }, { x: 380 }, { x: 620 }, { x: 880 }], duration: 3600,
};

function runSet(player, seeds, botMap = null) {
  const bots = CORE_BOTS.map((b) => (botMap ? botMap(JSON.parse(JSON.stringify(b))) : b));
  const species = [{ ...player, count: player.count ?? 24 }, ...bots];
  return seeds.map((seed) => {
    const sim = new Sim({ biome: M0_BIOME, species, seed }).runToEnd();
    return { sim, sc: score(sim, 0) };
  });
}

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const sd = (a) => { const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / Math.max(1, a.length - 1)); };

function causeTally(runs) {
  const t = {};
  for (const { sim } of runs) {
    for (const e of events(sim)) {
      if (e.sp !== 0 && !(e.kind === 'extinct' || e.kind === 'crash')) continue;
      const key = `${sim.species[e.sp].def.name}:${e.kind}:${e.cause || ''}`;
      t[key] = (t[key] || 0) + 1;
    }
  }
  return Object.entries(t).sort((a, b) => b[1] - a[1]).slice(0, 6);
}

function sampleLog(runs, who = 0) {
  const { sim } = runs[0];
  return events(sim).filter((e) => e.kind !== 'boom').slice(0, 7).map((e) => `      ${String(Math.floor(e.t / TPS / 60)) + ':' + String(Math.floor(e.t / TPS) % 60).padStart(2, '0')}  ${e.text}`).join('\n');
}

export function experiment(label, base, change, naive, botMap = null) {
  const seeds = Array.from({ length: SEEDS }, (_, i) => 7001 + i * 13);
  const variant = JSON.parse(JSON.stringify(base));
  for (const [k, v] of Object.entries(change)) variant.traits[k] = v;
  const A = runSet(base, seeds, botMap), B = runSet(variant, seeds, botMap);
  const a = A.map((r) => r.sc.total), b = B.map((r) => r.sc.total);
  const surv = (runs) => mean(runs.map((r) => r.sc.survival));
  const pooled = Math.sqrt((sd(a) ** 2 + sd(b) ** 2) / 2) || 1;
  const effect = (mean(b) - mean(a)) / pooled;
  const cvA = sd(a) / Math.max(1, mean(a)), cvB = sd(b) / Math.max(1, mean(b));
  const dir = Math.sign(mean(b) - mean(a));
  const surprising = dir !== 0 && dir !== naive.dir;
  const res = { label, change, a: mean(a), b: mean(b), sdA: sd(a), sdB: sd(b), effect, cvA, cvB, survA: surv(A), survB: surv(B), surprising, A, B };
  console.log(`\n=== ${label}`);
  console.log(`  change: ${JSON.stringify(change)}   naive expectation: ${naive.text}`);
  console.log(`  score  base ${mean(a).toFixed(0)} ± ${sd(a).toFixed(0)} (cv ${(cvA * 100).toFixed(0)}%)   variant ${mean(b).toFixed(0)} ± ${sd(b).toFixed(0)} (cv ${(cvB * 100).toFixed(0)}%)   effect ${effect.toFixed(2)} sd`);
  console.log(`  survival base ${(res.survA * 100).toFixed(0)}%  variant ${(res.survB * 100).toFixed(0)}%   → ${surprising ? 'SURPRISING' : 'as expected'}${Math.abs(effect) >= 1.5 ? ', significant' : ', NOT significant'}`);
  console.log('  base causes   :', JSON.stringify(causeTally(A)));
  console.log('  variant causes:', JSON.stringify(causeTally(B)));
  console.log('  variant event log (first seed):\n' + sampleLog(B));
  return res;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  // determinism check first
  const s1 = new Sim({ biome: M0_BIOME, species: CORE_BOTS, seed: 99 }).runToEnd().checksum();
  const s2 = new Sim({ biome: M0_BIOME, species: CORE_BOTS, seed: 99 }).runToEnd().checksum();
  console.log(`determinism: ${s1 === s2 ? 'OK' : 'FAILED'} (${s1.toString(16)} / ${s2.toString(16)})`);

  const hunter = core('Player', 'hunter', 'surface', 2, 3, 0, [R('full', 'rest')], 6);
  const grazer = core('Player', 'grazer', 'floor', 2, 2, 1, [R('predator_near', 'flee')], 20);
  const filter = core('Player', 'filter', 'twilight', 1, 2, 0, [R('predator_near', 'flee')], 30);
  const out = [];
  out.push(experiment('Hunter: more speed', hunter, { speed: 5 }, { dir: 1, text: 'a faster hunter catches more and scores higher' }));
  out.push(experiment('Hunter: more size', hunter, { size: 4 }, { dir: 1, text: 'a bigger hunter bites harder and scores higher' }));
  out.push(experiment('Grazer: armour 1 → 4', grazer, { armour: 4 }, { dir: 1, text: 'armour keeps it alive, so it scores higher' }));
  out.push(experiment('Filter: size 1 → 3', filter, { size: 3 }, { dir: 1, text: 'a bigger filter-feeder escapes small hunters and scores higher' }));
  out.push(experiment('Filter: speed 2 → 4', filter, { speed: 4 }, { dir: 1, text: 'a faster prey animal escapes more and scores higher' }));
  // Counter-experiment: same change, different world. The Brute hunts on the seabed instead of in deep water.
  const floorBrute = (b) => (b.name === 'Brute' ? { ...b, depth: 'floor', count: 6 } : b);
  out.push(experiment('Grazer: armour 1 → 4, with a seabed hunter', grazer, { armour: 4 }, { dir: 1, text: 'armour keeps it alive, so it scores higher' }, floorBrute));
  const passes = out.filter((r) => r.surprising && Math.abs(r.effect) >= 1.5 && r.cvA < 0.35 && r.cvB < 0.35);
  console.log(`\nM0 RESULT: ${passes.length} experiment(s) surprising + significant + low-variance: ${passes.map((p) => p.label).join('; ') || 'none'}`);
  console.log(passes.length ? 'PASS' : 'FAIL');
}
