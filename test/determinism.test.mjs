// The things that would be silently wrong: determinism (leaderboards and replays depend on it),
// share codes, budget enforcement, scoring bounds, and every shipped world actually running.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { Sim } from '../src/sim/sim.js';
import { BIOMES, ARENAS, biomeById } from '../src/data/biomes.js';
import { GHOSTS } from '../src/data/journal.js';
import { blankSpecies, sanitizeSpecies, encodeSpecies, decodeSpecies, traitCost, BUDGET } from '../src/sim/species.js';
import { CONDITIONS, ACTIONS } from '../src/sim/rules.js';
import { score } from '../src/sim/analysis.js';

const player = () => ({ ...blankSpecies(), name: 'Test', count: 20 });
const run = (biome, ticks, seed = 42) => {
  const sim = new Sim({ biome, species: [player(), ...biome.bots()], seed, duration: ticks });
  while (!sim.done()) sim.step();
  return sim;
};

test('same seed and species give the same world, tick for tick', () => {
  const b = biomeById('kelp');
  assert.equal(run(b, 600).checksum(), run(b, 600).checksum());
  assert.notEqual(run(b, 600, 1).checksum(), run(b, 600, 2).checksum());
});

test('replay: restoring a snapshot and stepping reproduces the original run', () => {
  const b = biomeById('trench');
  const a = new Sim({ biome: b, species: [player(), ...b.bots()], seed: 9, duration: 900 });
  a.run(300);
  const snap = a.snapshot();
  a.run(400);
  const want = a.checksum();
  const c = new Sim({ biome: b, species: [player(), ...b.bots()], seed: 9, duration: 900 });
  c.restore(snap);
  c.run(400);
  assert.equal(c.checksum(), want);
});

test('sim code never uses Math.random or wall-clock time', () => {
  for (const f of readdirSync(new URL('../src/sim/', import.meta.url))) {
    const src = readFileSync(new URL('../src/sim/' + f, import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(src, /Math\.random|Date\.now|performance\.now/, f);
  }
});

test('share codes round-trip and reject tampering', () => {
  const s = { ...blankSpecies(), name: 'Ålegræs ünïcode', hue: 300, diet: 'hunter', depth: 'deep', rules: [{ c: 'hungry', a: 'hunt' }, { c: 'full', a: 'rest' }] };
  const code = encodeSpecies(s, CONDITIONS, ACTIONS);
  const back = decodeSpecies(code, CONDITIONS, ACTIONS);
  assert.equal(back.name, s.name);
  assert.equal(back.diet, 'hunter');
  assert.deepEqual(back.rules, s.rules);
  assert.deepEqual(back.traits, sanitizeSpecies(s).traits);
  const bad = code.slice(0, -3) + (code.at(-3) === 'A' ? 'B' : 'A') + code.slice(-2);
  assert.equal(decodeSpecies(bad, CONDITIONS, ACTIONS), null);
  assert.equal(decodeSpecies('hello', CONDITIONS, ACTIONS), null);
});

test('sanitize enforces the trait budget and caps', () => {
  const s = sanitizeSpecies({ name: '<script>', traits: { size: 99, speed: 99, armour: 99, sense: 99, breed: 99, lifespan: 99, glow: 99, amphib: 99 } });
  assert.ok(traitCost(s.traits) <= BUDGET);
  assert.doesNotMatch(s.name, /[<>]/);
});

test('every campaign level and arena runs and scores within bounds', () => {
  const worlds = [
    ...BIOMES.map((b, i) => ({ b, bots: b.bots(), seed: 7000 + i * 101 })),
    ...ARENAS.map((a) => ({ b: biomeById(a.biome), bots: [...a.bots(), { ...GHOSTS[a.id], ghost: true }], seed: a.seed })),
  ];
  for (const w of worlds) {
    const sim = new Sim({ biome: w.b, species: [player(), ...w.bots], seed: w.seed, duration: 400 });
    while (!sim.done()) sim.step();
    for (const c of sim.creatures) assert.ok(Number.isInteger(c.x) && Number.isInteger(c.y), `${w.b.id}: non-integer position`);
    const sc = score(sim, 0);
    assert.ok(sc.total >= 0 && sc.total <= 1000, `${w.b.id}: score ${sc.total}`);
  }
});
