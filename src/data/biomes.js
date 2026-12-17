// Campaign biomes, ranked arenas and the unlock ladder.
import { bot } from './bots.js';

// palette: [surface water, deep water, accent glow, terrain]
export const BIOMES = [
  {
    id: 'shallows', name: 'Sunlit Shallows', depthLabel: '0–40 m', palette: ['#0b4a6e', '#041a2c', '#7ff6ff', '#0a2236'],
    pressure: 'Light everywhere and plankton everywhere. A few pike patrol the surface.',
    hint: 'Plankton grows where there is light. Something that can flee will outlive something that can’t.',
    light: [100, 70], plankton: 16000, surfaceY: 30, ground: [[0, 1200], [250, 1300], [500, 1240], [750, 1330], [1000, 1260]], groundNoise: 40,
    rockCount: 4, patches: [{ x: 160 }, { x: 520 }, { x: 860 }],
    bots: () => [bot('glasskrill', 40), bot('nibbler', 24), bot('pike', 4)],
    stars: [450, 650], unlock: { traits: ['armour'], diets: ['grazer'], conds: ['safe'], acts: ['hide'] },
    rays: true,
  },
  {
    id: 'kelp', name: 'Kelp Reef', depthLabel: '20–80 m', palette: ['#0a3f55', '#031420', '#9dff8a', '#08241a'],
    pressure: 'Rocks and kelp to hide in. Needle eels hunt anything soft and slow.',
    hint: 'Hiding stops you eating. Armour costs you all the time. Choose one.',
    light: [95, 45], plankton: 14000, ground: [[0, 1350], [200, 1280], [450, 1420], [700, 1300], [1000, 1380]], groundNoise: 60,
    rockCount: 16, patches: [{ x: 90 }, { x: 300 }, { x: 520 }, { x: 740 }, { x: 930 }],
    bots: () => [bot('nibbler', 9), bot('shellback', 12), bot('needle', 5), bot('glasskrill', 30)],
    stars: [480, 680], unlock: { diets: ['hunter'], conds: ['prey_near', 'crowded', 'alone'], acts: ['hunt', 'school'], slots: 3 },
    rays: true, kelp: true,
  },
  {
    id: 'blue', name: 'Open Blue', depthLabel: '0–200 m', palette: ['#0a3a78', '#020b22', '#6fb6ff', '#050f22'],
    pressure: 'No cover at all. Fast hunters, endless open water.',
    hint: 'A school confuses hunters. A crowd starves itself. Use “crowded” to tell those two apart.',
    light: [100, 30], plankton: 17000, ground: [[0, 1560], [1000, 1570]], groundNoise: 10, rockCount: 0,
    patches: [], bots: () => [bot('glasskrill', 34), bot('lanternfish', 14), bot('pike', 3), bot('needle', 2)],
    stars: [500, 700], unlock: { traits: ['glow'], conds: ['low_light'], acts: ['migrate'] },
    rays: true,
  },
  {
    id: 'twilight', metab: 85, name: 'Twilight Zone', depthLabel: '200–1000 m', palette: ['#0b1f4a', '#02040e', '#c8a0ff', '#060818'],
    pressure: 'Light fades out. Gulpers dangle lures in the dark.',
    hint: 'The surface is nearly empty here: the plankton hangs in a layer far below it. Glow finds mates in the dark, but hunters see it too.',
    foodBand: { y: 760, w: 360 }, light: [60, 10], plankton: 19000, planktonGrowth: 110, ground: [[0, 1540], [500, 1500], [1000, 1560]], groundNoise: 30, rockCount: 5,
    patches: [{ x: 250 }, { x: 750 }],
    bots: () => [bot('lanternfish', 16), bot('siphon', 12), bot('gulper', 4), bot('dragonfish', 3), bot('nibbler', 10)],
    stars: [480, 680], unlock: { traits: ['lifespan'], conds: ['full', 'starving'], acts: ['ascend', 'descend'] },
  },
  {
    id: 'drift', metab: 80, name: 'Midnight Drift', depthLabel: 'the vertical migration', palette: ['#071a3a', '#01030a', '#5fffd0', '#040a14'],
    pressure: 'The plankton cloud rises and sinks on a slow tide of its own.',
    hint: 'Where you prefer to live matters less than following the food, and following it costs energy.',
    light: [40, 5], plankton: 22000, planktonGrowth: 120, dvm: { from: 420, to: 1250, period: 1400 }, ground: [[0, 1560], [1000, 1540]], groundNoise: 20, rockCount: 3,
    patches: [], bots: () => [bot('lanternfish', 15), bot('siphon', 12), bot('gulper', 2), bot('needle', 6)],
    stars: [470, 670], unlock: { conds: ['attacked'], acts: ['wander'], slots: 4 },
  },
  {
    id: 'vents', metab: 85, name: 'Hydrothermal Vents', depthLabel: '2500 m', palette: ['#1a0d18', '#030103', '#ff9a4a', '#140806'],
    pressure: 'Black smokers feed rich bacterial mats. Get too close without armour and you boil.',
    hint: 'All the food is down by the smokers. Armour 2 or more survives the heat; anything softer has to feed at the edges.',
    foodBand: { y: 1330, w: 330 }, light: [12, 4], plankton: 14000, planktonGrowth: 100, ground: [[0, 1500], [300, 1450], [500, 1540], [700, 1440], [1000, 1520]], groundNoise: 40, rockCount: 6,
    vents: [260, 720], patches: [{ x: 480, cap: 60000 }],
    bots: () => [bot('ventcrab', 14), bot('dragonfish', 2), bot('boneworm', 10), bot('hagfish', 6), bot('lanternfish', 14)],
    stars: [460, 660], unlock: { diets: ['scavenger'], conds: ['corpse_near'], acts: ['breed'] },
    smoke: true,
  },
  {
    id: 'whalefall', metab: 65, name: 'Whale Fall', depthLabel: '3000 m', palette: ['#141428', '#020206', '#e8e2c8', '#0a0a12'],
    pressure: 'A whale carcass: a feast that rots away over the run.',
    hint: 'Marine snow and the carcass settle on the floor; the water above is a desert. The feast ends, so plan for after it.',
    foodBand: { y: 1320, w: 330 }, light: [10, 4], plankton: 11000, planktonGrowth: 70, whaleFall: { x: 500, e: 3000000 }, ground: [[0, 1520], [1000, 1530]], groundNoise: 25, rockCount: 3,
    patches: [{ x: 150, cap: 40000 }, { x: 850, cap: 40000 }],
    bots: () => [bot('hagfish', 5), bot('boneworm', 14), bot('gulper', 3), bot('siphon', 6)],
    stars: [470, 680], unlock: { conds: ['young', 'old', 'food_near'], slots: 5 },
  },
  {
    id: 'abyss', metab: 55, name: 'The Abyss', depthLabel: '4000–6000 m', palette: ['#06081a', '#000000', '#7d8cff', '#04040a'],
    pressure: 'Almost nothing lives here. Every calorie counts.',
    hint: 'What little food there is settles near the floor. Cheap bodies, long lives and patience.',
    foodBand: { y: 1340, w: 360 }, light: [6, 2], plankton: 16000, planktonGrowth: 60, ground: [[0, 1560], [1000, 1560]], groundNoise: 15, rockCount: 2,
    patches: [{ x: 500, cap: 50000 }],
    bots: () => [bot('siphon', 9), bot('gulper', 5), bot('hagfish', 5), bot('dragonfish', 2), bot('lanternfish', 16)],
    stars: [430, 640], unlock: { traits: ['amphib'], conds: ['on_land'], acts: ['go_land', 'go_water'] },
  },
  {
    id: 'tidepools', name: 'Tidepools', depthLabel: 'the intertidal', palette: ['#0f5266', '#06222e', '#ffe08a', '#1b2a22'],
    land: true, sky: ['#0c2b40', '#1d4d63'],
    pressure: 'The tide goes out. Whatever cannot breathe air has to find a pool, or die.',
    hint: 'The richest algae sits on rock that dries out at low tide. Lungs let you take it.',
    light: [100, 50], plankton: 15000, surfaceY: 470, tide: { period: 1500, range: 230 },
    ground: [[0, 380], [120, 400], [200, 520], [260, 470], [330, 600], [420, 560], [500, 720], [560, 680], [640, 860], [760, 1150], [1000, 1450]],
    groundNoise: 12, rockCount: 2,
    patches: [{ x: 140, land: true, cap: 70000 }, { x: 300, cap: 70000 }, { x: 470, cap: 70000 }, { x: 620, cap: 60000 }],
    bots: () => [bot('mudskipper', 16), bot('shorecrab', 10), bot('glasskrill', 30), bot('pike', 3)],
    stars: [460, 660], unlock: { slots: 6 },
  },
  {
    id: 'mangrove', name: 'Mangrove Roots', depthLabel: 'the tangled shore', palette: ['#0b3b34', '#031612', '#b8ff6a', '#10180c'],
    land: true, sky: ['#0b2420', '#173c2c'],
    pressure: 'Roots to hide in, mudbanks to cross, and a heron at the waterline.',
    hint: 'The heron spears anything that is stranded or slow. Roots hide you from it.',
    light: [80, 30], plankton: 14000, surfaceY: 520, tide: { period: 1700, range: 140 },
    ground: [[0, 420], [180, 460], [320, 600], [460, 640], [600, 820], [780, 1100], [1000, 1380]], groundNoise: 20,
    rocks: [[380, 560, 45], [470, 610, 40], [560, 700, 50], [650, 820, 45], [300, 520, 35]],
    patches: [{ x: 90, land: true, cap: 60000 }, { x: 240, land: true, cap: 60000 }, { x: 520, cap: 60000 }, { x: 760, cap: 60000 }],
    bots: () => [bot('mudskipper', 21), bot('shorecrab', 8), bot('nibbler', 14), bot('needle', 5), bot('heron', 1)],
    stars: [450, 650], unlock: {},
  },
  {
    id: 'shore', name: 'Moonlit Shore', depthLabel: 'night, above the waterline', palette: ['#0a1e3a', '#020611', '#9cffb0', '#0b1410'],
    land: true, night: true, sky: ['#02040c', '#0a1630'],
    pressure: 'Most of this world is dry land, lit by glowing fungus and patrolled by herons.',
    hint: 'On land, the glow is the food. Herons can see it too.',
    light: [30, 5], plankton: 16000, surfaceY: 760, tide: { period: 2000, range: 120 },
    ground: [[0, 560], [200, 600], [400, 660], [560, 740], [700, 900], [850, 1200], [1000, 1450]], groundNoise: 25,
    rockCount: 2,
    patches: [{ x: 70, land: true, glow: true, cap: 70000 }, { x: 250, land: true, glow: true, cap: 70000 }, { x: 430, land: true, glow: true, cap: 70000 }, { x: 800, cap: 50000 }],
    bots: () => [bot('glowworm', 11), bot('mudskipper', 24), bot('shorecrab', 8), bot('heron', 2), bot('lanternfish', 16)],
    stars: [450, 650], unlock: {},
  },
  {
    id: 'trench', metab: 70, name: 'The Trench', depthLabel: '10 900 m', palette: ['#0c0a22', '#000000', '#ff5fd2', '#07050e'],
    pressure: 'Everything at once: vents, a carcass, a drifting cloud of food, and the deep’s best hunters.',
    hint: 'Read the briefing. Find the niche nobody is filling.',
    light: [20, 2], plankton: 19000, planktonGrowth: 90, dvm: { from: 480, to: 1150, period: 1600 }, vents: [820], whaleFall: { x: 200, e: 1500000 },
    ground: [[0, 1450], [250, 1520], [500, 1580], [750, 1500], [1000, 1460]], groundNoise: 35, rockCount: 8,
    patches: [{ x: 500, cap: 60000 }],
    bots: () => [bot('lanternfish', 26), bot('siphon', 10), bot('gulper', 3), bot('dragonfish', 3), bot('needle', 3), bot('ventcrab', 10), bot('hagfish', 6), bot('boneworm', 6)],
    stars: [480, 700], unlock: {},
  },
];

export const BASE_UNLOCKS = {
  traits: ['size', 'speed', 'sense', 'breed'],
  diets: ['filter'],
  conds: ['always', 'predator_near', 'hungry'],
  acts: ['feed', 'flee', 'rest'],
  slots: 2,
};

/** Accumulate unlocks from cleared campaign levels. */
export function unlocksFor(clearedIds) {
  const u = { traits: [...BASE_UNLOCKS.traits], diets: [...BASE_UNLOCKS.diets], conds: [...BASE_UNLOCKS.conds], acts: [...BASE_UNLOCKS.acts], slots: BASE_UNLOCKS.slots };
  for (const b of BIOMES) {
    if (!clearedIds.includes(b.id)) continue;
    const x = b.unlock || {};
    for (const k of ['traits', 'diets', 'conds', 'acts']) for (const v of x[k] || []) if (!u[k].includes(v)) u[k].push(v);
    if (x.slots) u.slots = Math.max(u.slots, x.slots);
  }
  return u;
}

export const FULL_UNLOCKS = {
  traits: ['size', 'speed', 'armour', 'sense', 'breed', 'lifespan', 'glow', 'amphib'],
  diets: ['filter', 'grazer', 'hunter', 'scavenger'],
  conds: ['always', 'predator_near', 'prey_near', 'hungry', 'starving', 'full', 'safe', 'crowded', 'alone', 'low_light', 'corpse_near', 'young', 'old', 'on_land', 'attacked', 'food_near'],
  acts: ['feed', 'flee', 'hunt', 'school', 'migrate', 'hide', 'breed', 'rest', 'wander', 'ascend', 'descend', 'go_land', 'go_water'],
  slots: 6,
};

export const ARENAS = [
  { id: 'reef-clash', name: 'Reef Clash', biome: 'kelp', seed: 11021, bots: () => [bot('nibbler', 18), bot('shellback', 12), bot('needle', 5), bot('glasskrill', 30), bot('boneworm', 8)] },
  { id: 'blue-gauntlet', name: 'Blue Gauntlet', biome: 'blue', seed: 22417, bots: () => [bot('glasskrill', 68), bot('lanternfish', 26), bot('pike', 6), bot('needle', 4), bot('siphon', 6)] },
  { id: 'lantern-dark', name: 'Lantern Dark', biome: 'twilight', seed: 31337, bots: () => [bot('lanternfish', 34), bot('gulper', 3), bot('dragonfish', 3), bot('siphon', 8), bot('hagfish', 6)] },
  { id: 'vent-wars', name: 'Vent Wars', biome: 'vents', seed: 40999, bots: () => [bot('ventcrab', 7), bot('dragonfish', 3), bot('boneworm', 10), bot('hagfish', 6), bot('lanternfish', 14)] },
  { id: 'carrion', name: 'Carrion Field', biome: 'whalefall', seed: 52051, bots: () => [bot('hagfish', 5), bot('boneworm', 14), bot('gulper', 3), bot('siphon', 6), bot('dragonfish', 2)] },
  { id: 'tide-race', name: 'Tide Race', biome: 'tidepools', seed: 60601, bots: () => [bot('mudskipper', 10), bot('shorecrab', 8), bot('glasskrill', 45), bot('pike', 2), bot('heron', 1)] },
];

export const biomeById = (id) => BIOMES.find((b) => b.id === id);

/** Weekly world fallback when no server is configured: deterministic from the ISO week. */
export function isoWeek(d = new Date()) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const wk = Math.ceil(((t - y0) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(wk).padStart(2, '0')}`;
}
