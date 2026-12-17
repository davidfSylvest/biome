// Species definition, trait budget, derived stats, validation and share codes.
// All derived stats are integers so the simulation stays deterministic.

export const TRAITS = ['size', 'speed', 'armour', 'sense', 'breed', 'lifespan', 'glow', 'amphib'];
export const TRAIT_MAX = { size: 5, speed: 5, armour: 5, sense: 5, breed: 5, lifespan: 5, glow: 5, amphib: 3 };
export const TRAIT_COST = { size: 1, speed: 1, armour: 1, sense: 1, breed: 1, lifespan: 1, glow: 1, amphib: 2 };
export const BUDGET = 16;
export const DIETS = ['filter', 'grazer', 'hunter', 'scavenger'];
export const DEPTHS = ['surface', 'twilight', 'deep', 'floor'];
export const MUTATION_PERMILLE = [0, 40, 120, 300];
export const MAX_RULES = 6;

export const TRAIT_INFO = {
  size: { label: 'Size', desc: 'Bigger bodies bite harder, resist predators and hold more energy, but burn far more of it.' },
  speed: { label: 'Speed', desc: 'Outrun hunters or catch prey. Moving fast is expensive, and muscle costs upkeep even at rest.' },
  armour: { label: 'Armour', desc: 'Plates make you inedible to weaker hunters, but they slow you down and cost energy to maintain.' },
  sense: { label: 'Senses', desc: 'Detect food, prey and threats from further away. The cost of sensing grows quickly with range.' },
  breed: { label: 'Breeding', desc: 'Larger litters and shorter cooldowns. You can boom fast and crash just as fast.' },
  lifespan: { label: 'Lifespan', desc: 'Live longer and breed more often over a life, at a small upkeep cost.' },
  glow: { label: 'Glow', desc: 'Lures prey toward you in the dark and helps you find mates, but predators see you from much further away.' },
  amphib: { label: 'Lungs', desc: 'Survive out of water. Level 1 copes with a stranding, level 3 lives on land. Costs 2 points per level.' },
};

export const DIET_INFO = {
  filter: { label: 'Filter-feeder', desc: 'Strains plankton from the water. Cheap and steady, but plankton depends on light.' },
  grazer: { label: 'Grazer', desc: 'Crops mats and moss patches. Rich food, but the patches are fixed and contested.' },
  hunter: { label: 'Hunter', desc: 'Eats smaller creatures. Huge meals, but you live or die by your prey.' },
  scavenger: { label: 'Scavenger', desc: 'Eats corpses and marine snow. Thrives wherever things die.' },
};

export const DEPTH_INFO = {
  surface: 'Sunlit water: the most plankton and the most visibility.',
  twilight: 'Dim water: things are harder to see.',
  deep: 'Dark water: little food, and the light is mostly bioluminescence.',
  floor: 'The seabed: patches, corpses, rocks to hide behind.',
};

export function traitCost(traits) {
  let c = 0;
  for (const k of TRAITS) c += (traits[k] | 0) * TRAIT_COST[k];
  return c;
}

const _deriveCache = new Map();
/** Derived integer stats for a genome. */
export function derive(t, diet) {
  const key = diet + TRAITS.map((k) => t[k] | 0).join('');
  const hit = _deriveCache.get(key);
  if (hit) return hit;
  const size = t.size | 0, speed = t.speed | 0, armour = t.armour | 0, sense = t.sense | 0;
  const breed = t.breed | 0, lifespan = t.lifespan | 0, glow = t.glow | 0, amphib = t.amphib | 0;
  const M = 2 + size * 2;
  let maxSpd = 22 + speed * 7 - size - armour * 2;
  if (maxSpd < 10) maxSpd = 10;
  const d = {
    key, diet,
    size, speed, armour, sense, breed, lifespan, glow, amphib,
    M,
    radius: 5 + size * 3,
    maxSpd, // fixed-point units per tick
    accel: 3 + speed,
    maxE: M * 10000,
    senseR: 70 + sense * 36,
    bite: diet === 'hunter' ? 4 + size * 2 : 0,
    def: size + armour * 3,
    glowVis: glow * 22,
    lureR: glow > 0 ? 40 + glow * 25 : 0,
    maxAge: 1400 + lifespan * 500,
    maturity: diet === 'hunter' ? 320 : 160,
    litter: diet === 'hunter' ? 1 + (breed >= 4 ? 1 : 0) : 1 + (breed >= 2 ? 1 : 0) + (breed >= 4 ? 1 : 0),
    breedCd: (300 - breed * 35) * (diet === 'hunter' ? 2 : 1),
    upkeep: M * 5 + armour * M + sense * sense * 3 + glow * 6 + lifespan * M + speed * M + amphib * 10,
    strandLimit: [60, 500, 1500, 1e9][amphib],
    filterRate: diet === 'filter' ? 10 + M * 30 : diet === 'scavenger' ? 8 + M * 10 : 0,
    grazeRate: diet === 'grazer' ? 20 + M * 35 : 0,
    scavRate: diet === 'scavenger' ? 20 + M * 30 : 0,
  };
  _deriveCache.set(key, d);
  return d;
}

export function canEatStats(h, p) {
  if (h.diet !== 'hunter') return false;
  if (p.diet === 'hunter') return p.size + 2 <= h.size && p.def <= h.bite; // hunters fight back
  return p.size <= h.size + 1 && p.def <= h.bite;
}

export function blankSpecies() {
  return {
    v: 1,
    name: 'New species',
    hue: 190,
    diet: 'filter',
    depth: 'surface',
    traits: { size: 1, speed: 3, armour: 0, sense: 2, breed: 4, lifespan: 1, glow: 1, amphib: 0 },
    rules: [
      { c: 'predator_near', a: 'flee' },
      { c: 'crowded', a: 'school' },
    ],
    mutation: 1,
  };
}

/** Clamp and sanitise any species-ish object (from storage, share codes, network). */
export function sanitizeSpecies(s, opts = {}) {
  const budget = opts.budget ?? BUDGET;
  const out = blankSpecies();
  if (!s || typeof s !== 'object') return out;
  out.name = String(s.name ?? out.name).replace(/[^\p{L}\p{N} '\-.]/gu, '').slice(0, 24).trim() || 'Unnamed';
  out.hue = Math.max(0, Math.min(359, s.hue | 0));
  out.diet = DIETS.includes(s.diet) ? s.diet : 'filter';
  out.depth = DEPTHS.includes(s.depth) ? s.depth : 'surface';
  out.mutation = Math.max(0, Math.min(3, s.mutation | 0));
  const t = {};
  for (const k of TRAITS) t[k] = Math.max(0, Math.min(TRAIT_MAX[k], (s.traits && s.traits[k]) | 0));
  // Enforce budget by trimming from the end if over.
  let over = traitCost(t) - budget;
  for (let i = TRAITS.length - 1; i >= 0 && over > 0; i--) {
    const k = TRAITS[i];
    while (t[k] > 0 && over > 0) { t[k]--; over -= TRAIT_COST[k]; }
  }
  out.traits = t;
  out.rules = [];
  if (Array.isArray(s.rules)) {
    for (const r of s.rules.slice(0, opts.maxRules ?? MAX_RULES)) {
      if (r && typeof r.c === 'string' && typeof r.a === 'string' && /^[a-z_]{1,20}$/.test(r.c) && /^[a-z_]{1,20}$/.test(r.a)) out.rules.push({ c: r.c, a: r.a });
    }
  }
  return out;
}

// ---- Share codes: compact, URL-safe, checksummed. ----
const DIET_I = DIETS, DEPTH_I = DEPTHS;
export function encodeSpecies(s, conds, acts) {
  const nums = [1, s.hue, DIET_I.indexOf(s.diet), DEPTH_I.indexOf(s.depth), s.mutation, ...TRAITS.map((k) => s.traits[k] | 0), s.rules.length];
  for (const r of s.rules) nums.push(Math.max(0, conds.indexOf(r.c)), Math.max(0, acts.indexOf(r.a)));
  const name = unescape(encodeURIComponent(s.name));
  let bin = String.fromCharCode(nums.length);
  for (const n of nums) bin += String.fromCharCode(n >> 8, n & 255);
  bin += name;
  let ck = 0;
  for (let i = 0; i < bin.length; i++) ck = (ck * 31 + bin.charCodeAt(i)) & 0xff;
  bin += String.fromCharCode(ck);
  const b64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(bin, 'binary').toString('base64');
  return 'BIO1-' + b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeSpecies(code, conds, acts) {
  try {
    code = String(code).trim();
    if (!code.startsWith('BIO1-')) return null;
    let b64 = code.slice(5).replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
    let ck = 0;
    for (let i = 0; i < bin.length - 1; i++) ck = (ck * 31 + bin.charCodeAt(i)) & 0xff;
    if (ck !== bin.charCodeAt(bin.length - 1)) return null;
    const n = bin.charCodeAt(0);
    const nums = [];
    for (let i = 0; i < n; i++) nums.push((bin.charCodeAt(1 + i * 2) << 8) | bin.charCodeAt(2 + i * 2));
    const name = decodeURIComponent(escape(bin.slice(1 + n * 2, bin.length - 1)));
    let p = 1;
    const s = { hue: nums[p++], diet: DIET_I[nums[p++]], depth: DEPTH_I[nums[p++]], mutation: nums[p++], traits: {}, rules: [], name };
    for (const k of TRAITS) s.traits[k] = nums[p++];
    const rc = nums[p++];
    for (let i = 0; i < rc; i++) s.rules.push({ c: conds[nums[p++]], a: acts[nums[p++]] });
    return sanitizeSpecies(s);
  } catch {
    return null;
  }
}
