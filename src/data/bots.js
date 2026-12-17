// Hand-tuned bot species. Every bot obeys the same 16-point budget as the player
// unless marked `native` (campaign-only locals that are allowed to bend the rules).
const R = (c, a) => ({ c, a });

export const BOTS = {
  glasskrill: {
    name: 'Glasskrill', hue: 185, diet: 'filter', depth: 'surface', mutation: 1,
    traits: { size: 0, speed: 3, armour: 0, sense: 2, breed: 5, lifespan: 0, glow: 0, amphib: 0 },
    rules: [R('predator_near', 'flee')],
    lore: 'Transparent and numberless. Everything in the sea eats them eventually.',
  },
  lanternfish: {
    name: 'Lanternfish', hue: 55, diet: 'filter', depth: 'twilight', mutation: 1,
    traits: { size: 1, speed: 3, armour: 0, sense: 2, breed: 3, lifespan: 1, glow: 2, amphib: 0 },
    rules: [R('predator_near', 'school')],
    lore: 'Schools of tiny lights. Their glow finds mates in the dark, and draws teeth.',
  },
  shellback: {
    name: 'Shellback', hue: 25, diet: 'grazer', depth: 'floor', mutation: 1,
    traits: { size: 2, speed: 0, armour: 4, sense: 2, breed: 3, lifespan: 2, glow: 0, amphib: 0 },
    rules: [],
    lore: 'A slow tank that crops seabed mats. Most hunters cannot crack it.',
  },
  nibbler: {
    name: 'Reef Nibbler', hue: 320, diet: 'grazer', depth: 'floor', mutation: 1,
    traits: { size: 1, speed: 3, armour: 0, sense: 3, breed: 4, lifespan: 0, glow: 0, amphib: 0 },
    rules: [R('predator_near', 'flee')],
    lore: 'A quick, soft grazer that breeds fast. It wins every race for food it is not eaten during.',
  },
  needle: {
    name: 'Needle Eel', hue: 200, diet: 'hunter', depth: 'twilight', mutation: 1,
    traits: { size: 2, speed: 5, armour: 0, sense: 2, breed: 2, lifespan: 1, glow: 0, amphib: 0 },
    rules: [R('hungry', 'hunt'), R('full', 'rest')],
    lore: 'Pure speed. It catches anything soft, then starves when nothing soft is left.',
  },
  gulper: {
    name: 'Gulper', hue: 280, diet: 'hunter', depth: 'twilight', mutation: 1,
    traits: { size: 4, speed: 0, armour: 0, sense: 2, breed: 1, lifespan: 3, glow: 4, amphib: 0 },
    rules: [R('hungry', 'hunt')],
    lore: 'An ambusher. It hangs motionless and lets its lure do the swimming.',
  },
  boneworm: {
    name: 'Boneworm', hue: 95, diet: 'scavenger', depth: 'floor', mutation: 1,
    traits: { size: 1, speed: 2, armour: 0, sense: 3, breed: 3, lifespan: 1, glow: 0, amphib: 0 },
    rules: [R('predator_near', 'flee'), R('corpse_near', 'feed')],
    lore: 'It smells death across the abyss. Where hunters thrive, so does the boneworm.',
  },
  siphon: {
    name: 'Siphon', hue: 160, diet: 'filter', depth: 'deep', mutation: 1,
    traits: { size: 4, speed: 2, armour: 3, sense: 1, breed: 2, lifespan: 2, glow: 0, amphib: 0 },
    rules: [R('crowded', 'wander')],
    lore: 'A drifting colony the size of a bus. Too big for most mouths.',
  },
  pike: {
    name: 'Shiver Pike', hue: 0, diet: 'hunter', depth: 'surface', mutation: 1,
    traits: { size: 2, speed: 4, armour: 0, sense: 3, breed: 2, lifespan: 1, glow: 0, amphib: 0 },
    rules: [R('full', 'wander')],
    lore: 'A sunlit-water sprinter. It eats glasskrill and anything else small enough to swallow.',
  },
  hagfish: {
    name: 'Hagfish', hue: 340, diet: 'scavenger', depth: 'floor', mutation: 1,
    traits: { size: 3, speed: 1, armour: 2, sense: 3, breed: 2, lifespan: 2, glow: 0, amphib: 0 },
    rules: [R('corpse_near', 'feed'), R('hungry', 'wander')],
    lore: 'Slime and patience. It outlasts everything by eating what everything leaves behind.',
  },
  // ---- campaign natives / later bots ----
  ventcrab: {
    name: 'Vent Crab', hue: 15, diet: 'grazer', depth: 'floor', mutation: 1,
    traits: { size: 2, speed: 1, armour: 4, sense: 2, breed: 3, lifespan: 2, glow: 0, amphib: 0 },
    rules: [],
    lore: 'Armoured against both the heat and the bite.',
  },
  dragonfish: {
    name: 'Dragonfish', hue: 300, diet: 'hunter', depth: 'deep', mutation: 1,
    traits: { size: 3, speed: 2, armour: 0, sense: 4, breed: 1, lifespan: 2, glow: 3, amphib: 0 },
    rules: [R('predator_near', 'flee'), R('hungry', 'hunt')],
    lore: 'It sees by a red light that nothing else can.',
  },
  mudskipper: {
    name: 'Mudskipper', hue: 45, diet: 'grazer', depth: 'surface', mutation: 1,
    traits: { size: 1, speed: 2, armour: 0, sense: 2, breed: 3, lifespan: 1, glow: 0, amphib: 2 },
    rules: [R('predator_near', 'flee'), R('on_land', 'feed'), R('hungry', 'go_land')],
    lore: 'A fish that has decided water is optional.',
  },
  shorecrab: {
    name: 'Shore Crab', hue: 10, diet: 'scavenger', depth: 'floor', mutation: 1,
    traits: { size: 2, speed: 1, armour: 3, sense: 2, breed: 2, lifespan: 1, glow: 0, amphib: 2 },
    rules: [R('corpse_near', 'feed')],
    lore: 'It picks over everything the tide strands.',
  },
  heron: {
    name: 'Moon Heron', hue: 210, diet: 'hunter', depth: 'surface', mutation: 1, native: true,
    traits: { size: 4, speed: 2, armour: 0, sense: 4, breed: 1, lifespan: 3, glow: 0, amphib: 3 },
    rules: [R('prey_near', 'hunt'), R('full', 'go_land')],
    lore: 'Stands at the tide line and spears anything stranded or slow.',
  },
  glowworm: {
    name: 'Glowworm', hue: 140, diet: 'grazer', depth: 'surface', mutation: 1,
    traits: { size: 0, speed: 1, armour: 0, sense: 2, breed: 4, lifespan: 1, glow: 2, amphib: 3 },
    rules: [R('on_land', 'feed'), R('always', 'go_land')],
    lore: 'Land-bound grazers that carpet the shore in green light.',
  },
};

export const DEFAULT_COUNT = { filter: 40, grazer: 28, hunter: 8, scavenger: 14 };

export function bot(id, count, over = {}) {
  const b = BOTS[id];
  if (!b) throw new Error('unknown bot ' + id);
  const M = 2 + b.traits.size * 2;
  return { ...JSON.parse(JSON.stringify(b)), id, resident: true, count: count ?? Math.max(4, Math.round((DEFAULT_COUNT[b.diet] * 6) / (M + 4))), ...over };
}
