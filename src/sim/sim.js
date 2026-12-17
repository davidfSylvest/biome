// Deterministic ecosystem simulation. Integer maths only; seeded RNG only.
import { Rng } from './rng.js';
import { Env, W, H, FP, PC } from './world.js';
import { derive, canEatStats, MUTATION_PERMILLE, TRAITS, TRAIT_MAX, TRAIT_COST } from './species.js';

export const TPS = 20;
const IMM_EVERY = 300; // ticks between immigration checks (15 s)
export const SP_CAP = 220;
export const TOTAL_CAP = 800;
export const DEATH = { starve: 1, eaten: 2, old: 3, strand: 4, heat: 5 };
export const DEATH_NAMES = ['', 'starved', 'eaten', 'old age', 'stranded', 'boiled'];
const A = { feed: 0, flee: 1, hunt: 2, school: 3, migrate: 4, hide: 5, breed: 6, rest: 7, wander: 8, ascend: 9, descend: 10, go_land: 11, go_water: 12 };
export const ACT_NAMES = Object.keys(A);
const HASH = 64 * FP; // spatial hash cell (fp)
const HC = Math.ceil((W * FP) / HASH), HR = Math.ceil((H * FP) / HASH);
const ROTS = [0, 1, 2, 3, 4, 5]; // 45, 90, 135 deg each side handled via sign
const ROT_C = [707, 0, -707, 707, 0, -707];
const ROT_S = [707, 1000, 707, -707, -1000, -707];
const DEPTH_FRAC = { surface: 1, twilight: 3, deep: 5, floor: 7 }; // eighths of water column

export function isqrt(n) {
  if (n <= 0) return 0;
  let x = Math.floor(Math.sqrt(n));
  while (x * x > n) x--;
  while ((x + 1) * (x + 1) <= n) x++;
  return x;
}

function newStats() {
  return { births: 0, imm: 0, d: [0, 0, 0, 0, 0, 0], eatenBy: {}, food: { pl: 0, pa: 0, co: 0, pr: 0 } };
}

export class Sim {
  /**
   * @param {object} cfg { biome, species: [def...], seed, duration (ticks), counts?: [n...] }
   */
  constructor(cfg) {
    this.cfg = cfg;
    this.biome = cfg.biome;
    this.seed = cfg.seed >>> 0;
    this.rng = new Rng(this.seed);
    this.env = new Env(this.biome, this.seed);
    this.duration = cfg.duration ?? this.biome.duration ?? 3600;
    this.metab = this.biome.metab ?? 100;
    this.fx = null; // cosmetic event queue, filled only when a renderer attaches one
    this.tick = 0;
    this.nextId = 1;
    this.species = cfg.species.map((s, i) => ({
      def: s, idx: i, rules: s.rules || [], mutation: MUTATION_PERMILLE[s.mutation | 0] ?? 0,
      base: derive(s.traits, s.diet), depthFrac: DEPTH_FRAC[s.depth] ?? 3,
      pop: 0, alive: true, extinctAt: -1, peak: 0, cur: newStats(),
      // Residents (not the player, not ghost rivals) trickle back in from open water when they collapse.
      immigrant: cfg.immigration ? !!cfg.immigration[i] : !!s.resident && !s.ghost,
    }));
    this.n = this.species.length;
    // cumulative food web: foodFrom[eater][source] energy (source = species index)
    this.foodFrom = this.species.map(() => new Array(this.n).fill(0));
    this.killsBy = this.species.map(() => new Array(this.n).fill(0));
    this.history = []; // one record per second
    this.creatures = [];
    this.corpses = [];
    this.born = [];
    this.hashHead = new Int32Array(HC * HR);
    this.hashNext = new Int32Array(TOTAL_CAP + 64);
    this.maxGlow = 0;
    if (this.biome.whaleFall) {
      const x = this.biome.whaleFall.x;
      const gy = this.env.groundY[this.env.col(x)];
      this.corpses.push({ x: x * FP, y: (gy - 20) * FP, e: this.biome.whaleFall.e || 500000, M: 40, sp: -1, big: 1 });
    }
    for (const sp of this.species) {
      const count = cfg.counts?.[sp.idx] ?? sp.def.count ?? 30;
      for (let i = 0; i < count; i++) this.spawn(sp, sp.base, null, sp.base.maxE * 6 / 10 | 0, this.rng.range(0, sp.base.maxAge / 3 | 0));
    }
    this.record();
  }

  // ---------- helpers ----------
  bandY(sp, xU) {
    const env = this.env, c = env.col(xU);
    const top = Math.max(env.waterTop[c], 0), bot = env.groundY[c];
    if (sp.depthFrac === 7) return bot - 30;
    return top + Math.trunc(((bot - top) * sp.depthFrac) / 8);
  }

  spawn(sp, g, parent, energy, age = 0) {
    if (this.creatures.length + this.born.length >= TOTAL_CAP) return null;
    const env = this.env, rng = this.rng;
    let x = 0, y = 0;
    if (parent) {
      x = parent.x + rng.range(-12, 12) * FP; y = parent.y + rng.range(-12, 12) * FP;
      if (!this.passable(g, x >> 4, y >> 4, true)) { x = parent.x; y = parent.y; }
    } else {
      let ok = false;
      for (let tries = 0; tries < 60 && !ok; tries++) {
        const xu = rng.range(20, W - 20);
        const by = this.bandY(sp, xu) + rng.range(-90, 90);
        if (env.isWaterU(xu, by) || (g.amphib >= 2 && !env.solidU(xu, by) && env.solidU(xu, by + 12))) { x = xu * FP; y = by * FP; ok = true; }
      }
      for (let tries = 0; tries < 400 && !ok; tries++) {
        const xu = rng.range(20, W - 20), yu = rng.range(20, H - 20);
        if (env.isWaterU(xu, yu)) { x = xu * FP; y = yu * FP; ok = true; }
      }
      if (!ok) { x = (W / 2) * FP; y = (H / 2) * FP; }
    }
    const c = {
      id: this.nextId++, sp: sp.idx, g, x, y, px: x, py: y, vx: 0, vy: 0, e: energy, age,
      act: A.feed, rule: -1, tgt: null, tx: x, ty: y, spd: 0, cd: 60 + rng.int(120), atk: 0, startle: 0,
      hidden: 0, strand: 0, dead: 0, wt: 0, det: 0, hp: 1000, patch: null, chase: 0, off: 0, fx: 0, fy: 0, darkCd: 0, close: 0, kinN: 0, kx: 0, ky: 0, kvx: 0, kvy: 0, mate: 0, light: 100,
      gen: parent ? parent.gen + 1 : 0,
    };
    this.born.push(c);
    return c;
  }

  blocked(c, dvx, dvy) {
    const len = isqrt(dvx * dvx + dvy * dvy) || 1;
    const look = (c.g.radius + 14) * FP;
    const px = c.x + Math.trunc((dvx * look) / len), py = c.y + Math.trunc((dvy * look) / len);
    return !this.passable(c.g, px >> 4, py >> 4, this.env.isWaterU(c.x >> 4, c.y >> 4));
  }

  passable(g, xu, yu, inWaterNow) {
    const env = this.env;
    if (xu < 2 || xu >= W - 2 || yu < 2 || yu >= H - 2) return false;
    if (env.solidU(xu, yu)) return false;
    if (env.isWaterU(xu, yu)) return true;
    if (g.amphib > 0) return true; // can climb out
    return !inWaterNow; // stranded creatures may flop through air
  }

  canEat(h, p) { return canEatStats(h.g, p.g) && h.sp !== p.sp; }

  mutate(sp, g) {
    if (!sp.mutation || !this.rng.permille(sp.mutation)) return g;
    const t = {};
    for (const k of TRAITS) t[k] = g[k];
    const from = TRAITS.filter((k) => t[k] > 0 && k !== 'amphib');
    const to = TRAITS.filter((k) => t[k] < TRAIT_MAX[k] && k !== 'amphib');
    if (!from.length || !to.length) return g;
    const a = from[this.rng.int(from.length)], b = to[this.rng.int(to.length)];
    if (a === b) return g;
    t[a] -= 1; t[b] += 1;
    if (TRAIT_COST[a] !== TRAIT_COST[b]) return g;
    return derive(t, g.diet);
  }

  // ---------- main loop ----------
  done() { return this.tick >= this.duration || (this.creatures.length === 0 && this.born.length === 0); }

  step() {
    const env = this.env, t = this.tick;
    if (this.born.length) { for (const b of this.born) this.creatures.push(b); this.born.length = 0; }
    if (t % 10 === 0 && this.biome.tide) env.updateWater(t);
    if (t % 40 === 0) env.updateCaps(t);
    if (t % 4 === 0) env.growPlankton();
    if (t % 4 === 1) this.growPatches();
    this.updateCorpses();
    if (t % IMM_EVERY === IMM_EVERY / 2 && t > IMM_EVERY) this.immigrate();
    this.rebuildHash();

    const cs = this.creatures;
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i];
      if (c.dead) continue;
      if ((t + c.id) % 3 === 0) this.decide(c);
      this.act(c);
    }
    // compaction (stable)
    let j = 0;
    for (let i = 0; i < cs.length; i++) if (!cs[i].dead) cs[j++] = cs[i];
    cs.length = j;
    this.tick++;
    if (this.tick % TPS === 0) this.record();
  }

  /** A collapsed resident population is topped up by a pair of adults drifting in from outside the frame. */
  immigrate() {
    for (const sp of this.species) {
      if (!sp.immigrant || sp.pop >= 2) continue;
      const g = sp.base;
      for (let k = 0; k < 2; k++) {
        const c = this.spawn(sp, g, null, (g.maxE * 7) / 10 | 0, g.maturity);
        if (c) { sp.cur.imm++; sp.pop++; sp.alive = true; }
      }
    }
  }

  run(ticks) { for (let i = 0; i < ticks && !this.done(); i++) this.step(); }
  runToEnd() { while (!this.done()) this.step(); if (this.tick % TPS !== 0) this.record(); return this; }

  growPatches() {
    for (const p of this.env.patches) {
      if (p.amt < p.cap) p.amt = Math.min(p.cap, p.amt + p.regen + Math.trunc(((p.amt + (p.cap >> 4)) * (p.cap - p.amt) * p.rate) / (p.cap * 1000)));
    }
  }

  updateCorpses() {
    const env = this.env;
    let j = 0;
    for (const k of this.corpses) {
      const xu = k.x >> 4, yu = k.y >> 4;
      if (env.isWaterU(xu, yu + 4) && !env.solidU(xu, yu + 4)) k.y += 24; // sink
      else if (!env.solidU(xu, yu + 4)) k.y += 48; // fall through air
      k.e -= k.big ? 6 + (k.e >> 13) : 3 + (k.e >> 9);
      if (k.e > 0) this.corpses[j++] = k;
    }
    this.corpses.length = j;
    if (this.corpses.length > 160) this.corpses.splice(0, this.corpses.length - 160);
  }

  rebuildHash() {
    const head = this.hashHead, next = this.hashNext, cs = this.creatures;
    head.fill(-1);
    if (next.length < cs.length) this.hashNext = new Int32Array(cs.length * 2);
    let mg = 0;
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i];
      const hc = Math.min(HC - 1, Math.max(0, (c.x / HASH) | 0)), hr = Math.min(HR - 1, Math.max(0, (c.y / HASH) | 0));
      const h = hr * HC + hc;
      this.hashNext[i] = head[h];
      head[h] = i;
      if (c.g.glowVis > mg) mg = c.g.glowVis;
    }
    this.maxGlow = mg;
  }

  // ---------- sensing + rule evaluation ----------
  decide(c) {
    const g = c.g, sp = this.species[c.sp], env = this.env, cs = this.creatures;
    const xu = c.x >> 4, yu = c.y >> 4;
    const light = (c.light = env.lightAt(yu));
    const senseFp = (g.senseR * FP * Math.max(40, light)) / 100 | 0;
    const R = senseFp + this.maxGlow * FP;
    const hc0 = Math.max(0, ((c.x - R) / HASH) | 0), hc1 = Math.min(HC - 1, ((c.x + R) / HASH) | 0);
    const hr0 = Math.max(0, ((c.y - R) / HASH) | 0), hr1 = Math.min(HR - 1, ((c.y + R) / HASH) | 0);
    let threat = null, tD = 1e18, prey = null, pD = 1e18, lure = null, lD = 1e18;
    let kinN = 0, kx = 0, ky = 0, kvx = 0, kvy = 0, crowd = 0, close = 0, mateD = 1e18;
    const head = this.hashHead, next = this.hashNext;
    const isHunter = g.diet === 'hunter';
    for (let hr = hr0; hr <= hr1; hr++) for (let hc = hc0; hc <= hc1; hc++) {
      for (let k = head[hr * HC + hc]; k !== -1; k = next[k]) {
        const o = cs[k];
        if (o === c || o.dead) continue;
        const dx = o.x - c.x, dy = o.y - c.y;
        const d2 = dx * dx + dy * dy;
        if (o.sp === c.sp) {
          if (d2 < 120 * 120 * 256) {
            kinN++; kx += o.x; ky += o.y; kvx += o.vx; kvy += o.vy;
            if (d2 < 60 * 60 * 256) close++;
          }
          if (d2 < mateD) mateD = d2;
        }
        if (d2 < 50 * 50 * 256) crowd++;
        let det = senseFp + (o.hidden ? 0 : o.g.glowVis * FP);
        if (o.hidden && det > 25 * FP) det = 25 * FP;
        if (d2 > det * det) continue;
        if (o.sp !== c.sp) {
          if (d2 < tD && d2 < 110 * 110 * 256 && this.canEat(o, c)) { threat = o; tD = d2; }
          if (isHunter && d2 < pD && this.canEat(c, o)) { prey = o; pD = d2; }
          if (!isHunter && o.g.lureR > 0 && !o.hidden && light < 50 && d2 < o.g.lureR * o.g.lureR * 256 && d2 < lD) { lure = o; lD = d2; }
        }
      }
    }
    if (kinN) { kx = (kx / kinN) | 0; ky = (ky / kinN) | 0; kvx = (kvx / kinN) | 0; kvy = (kvy / kinN) | 0; }
    c.kinN = kinN; c.kx = kx; c.ky = ky; c.kvx = kvx; c.kvy = kvy; c.close = close;
    // in the dark, finding a mate takes longer unless you glow
    c.mate = sp.pop >= 2 ? 1 : 0;
    c.darkCd = light < 50 ? Math.max(0, 30 - g.glow * 8) : 0;
    const ctx = { threat, prey, lure, crowd, light, corpse: null, cD: 1e18, patch: null };
    if (g.diet === 'scavenger' || sp.rules.some((r) => r.c === 'corpse_near')) {
      const cr = (g.diet === 'scavenger' ? g.senseR * FP * 2 : senseFp); // scavengers hunt by smell, not sight
      for (const k of this.corpses) {
        const dx = k.x - c.x, dy = k.y - c.y, d2 = k.big ? (dx * dx + dy * dy) >> 4 : dx * dx + dy * dy;
        if (d2 < cr * cr && d2 < ctx.cD) { ctx.corpse = k; ctx.cD = d2; }
      }
    }
    if (g.diet === 'grazer') ctx.patch = this.findPatch(c, (g.senseR * 3 + 300) * FP);

    c.hidden = c.act === A.hide && c.hidden ? 1 : 0;
    if (this.canBreed(c, 80)) this.breed(c); // instinct
    const rules = sp.rules;
    for (let i = 0; i < rules.length; i++) {
      if (!this.cond(c, rules[i].c, ctx)) continue;
      if (this.apply(c, rules[i].a, ctx)) { c.rule = i; return; }
    }
    c.rule = -1;
    this.apply(c, 'feed', ctx);
  }

  cond(c, name, ctx) {
    const g = c.g;
    switch (name) {
      case 'always': return true;
      case 'predator_near': return !!ctx.threat;
      case 'safe': return !ctx.threat;
      case 'prey_near': return !!ctx.prey;
      case 'hungry': return c.e * 100 < g.maxE * 40;
      case 'starving': return c.e * 100 < g.maxE * 20;
      case 'full': return c.e * 100 > g.maxE * 75;
      case 'crowded': return ctx.crowd >= 6;
      case 'alone': return c.kinN === 0;
      case 'low_light': return ctx.light < 45;
      case 'corpse_near': return !!ctx.corpse;
      case 'young': return c.age < g.maturity;
      case 'old': return c.age * 4 > g.maxAge * 3;
      case 'on_land': return !this.env.isWaterU(c.x >> 4, c.y >> 4);
      case 'attacked': return c.startle > 0;
      case 'food_near':
        if (g.diet === 'hunter') return !!ctx.prey;
        if (g.diet === 'grazer') return !!ctx.patch;
        if (g.diet === 'scavenger') return !!ctx.corpse;
        return this.env.plankton[this.env.pIndex(c.x >> 4, c.y >> 4)] > 4000;
      default: return false;
    }
  }

  findPatch(c, range) {
    const cur = c.patch;
    if (cur && cur.amt > cur.cap / 6) return cur;
    let best = null, bs = -1;
    for (const p of this.env.patches) {
      if (p.amt < p.cap / 12) continue;
      if (p.land && c.g.amphib === 0) continue;
      const dx = p.x - c.x, dy = p.y - c.y;
      const d = isqrt(dx * dx + dy * dy);
      if (d > range + p.r) continue;
      const score = Math.trunc((p.amt * 1000) / (d + 400 * FP));
      if (score > bs) { bs = score; best = p; }
    }
    c.patch = best;
    return best;
  }

  setMove(c, act, tx, ty, spdPct, tgt = null) {
    c.act = act; c.tx = tx | 0; c.ty = ty | 0; c.spd = Math.max(4, (c.g.maxSpd * spdPct) / 100 | 0); c.tgt = tgt;
  }

  wanderTarget(c) {
    const sp = this.species[c.sp];
    if (c.wt <= this.tick || Math.abs(c.x - c.tx) + Math.abs(c.y - c.ty) < 30 * FP) {
      const xu = Math.max(20, Math.min(W - 20, (c.x >> 4) + this.rng.range(-220, 220)));
      const yu = this.bandY(sp, xu) + this.rng.range(-80, 80);
      c.wt = this.tick + 160 + this.rng.int(80);
      return [xu * FP, yu * FP];
    }
    return [c.tx, c.ty];
  }

  canBreed(c, thrPct) {
    const g = c.g, sp = this.species[c.sp];
    if (!(c.age >= g.maturity && c.cd <= 0 && c.e * 100 >= g.maxE * thrPct && c.mate && sp.pop < SP_CAP)) return false;
    return this.foodOK(c);
  }

  /** Animals only breed when the food around them is plentiful (prevents lagging overshoot). */
  foodOK(c) {
    const env = this.env, g = c.g;
    if (g.diet === 'filter') {
      const i = env.pIndex(c.x >> 4, c.y >> 4);
      return env.plankton[i] * 100 >= env.pcap[i] * 45;
    }
    if (g.diet === 'grazer') { const p = c.patch; return !!p && p.amt * 100 >= p.cap * 45; }
    return true;
  }

  breed(c) {
    const g = c.g, sp = this.species[c.sp];
    const cost = (g.maxE * 50) / 100 | 0;
    c.e -= cost;
    c.cd = g.breedCd + Math.trunc((g.breedCd * (c.darkCd | 0)) / 100);
    if (this.fx && this.fx.length < 200) this.fx.push({ x: c.x, y: c.y, type: 'birth' });
    const each = ((cost * 85) / 100 / g.litter) | 0;
    for (let i = 0; i < g.litter; i++) {
      const ng = this.mutate(sp, g);
      if (this.spawn(sp, ng, c, Math.min(each, ng.maxE))) { sp.cur.births++; sp.pop++; }
    }
  }

  apply(c, name, ctx) {
    const g = c.g, env = this.env;
    switch (name) {
      case 'flee': {
        const th = ctx.threat || (c.startle > 0 && c.tgt && !c.tgt.dead ? c.tgt : null);
        if (!th) return false;
        let dx = c.x - th.x, dy = c.y - th.y;
        if (dx === 0 && dy === 0) dx = FP;
        this.setMove(c, A.flee, c.x + dx * 4, c.y + dy * 4, 100, th);
        return true;
      }
      case 'hunt':
        if (!ctx.prey || c.e * 100 > g.maxE * 92 || c.atk > 20) return false; // satiated, digesting or winded
        this.setMove(c, A.hunt, ctx.prey.x, ctx.prey.y, 100, ctx.prey);
        return true;
      case 'school': {
        if (c.kinN === 0) return false;
        const threat = ctx.threat;
        this.feed(c, ctx);
        c.fx = c.tx; c.fy = c.ty;
        if (threat) { c.fx = c.x + (c.x - threat.x); c.fy = c.y + (c.y - threat.y); }
        c.act = A.school; c.spd = (g.maxSpd * (threat ? 85 : 55)) / 100 | 0; c.tgt = null;
        return true;
      }
      case 'migrate': {
        const by = this.bandY(this.species[c.sp], c.x >> 4) * FP;
        if (Math.abs(by - c.y) < 60 * FP) return false;
        this.setMove(c, A.migrate, c.x, by, 70);
        return true;
      }
      case 'ascend': this.setMove(c, A.ascend, c.x, c.y - 200 * FP, 60); return true;
      case 'descend': this.setMove(c, A.descend, c.x, c.y + 200 * FP, 60); return true;
      case 'hide': {
        const spot = this.findHide(c);
        if (!spot) return false;
        this.setMove(c, A.hide, spot[0], spot[1], 70);
        return true;
      }
      case 'breed':
        if (!this.canBreed(c, 55)) return false;
        this.breed(c);
        return this.apply(c, 'feed', ctx);
      case 'rest': c.act = A.rest; c.tgt = null; c.spd = 0; return true;
      case 'wander': { const [x, y] = this.wanderTarget(c); this.setMove(c, A.wander, x, y, 40); return true; }
      case 'go_land': {
        if (g.amphib === 0) return false;
        const p = this.findLand(c);
        if (!p) return false;
        this.setMove(c, A.go_land, p[0], p[1], 60);
        return true;
      }
      case 'go_water': {
        if (env.isWaterU(c.x >> 4, c.y >> 4)) return false;
        const p = this.findWater(c);
        if (!p) return false;
        this.setMove(c, A.go_water, p[0], p[1], 80);
        return true;
      }
      case 'feed':
      default:
        return this.feed(c, ctx);
    }
  }

  feed(c, ctx) {
    const g = c.g, env = this.env, sp = this.species[c.sp];
    const xu = c.x >> 4, yu = c.y >> 4;
    switch (g.diet) {
      case 'hunter':
        if (ctx.prey && c.e * 100 < g.maxE * 65 && c.atk <= 20) { this.setMove(c, A.hunt, ctx.prey.x, ctx.prey.y, 100, ctx.prey); return true; }
        if (g.glow >= 2 && ctx.light < 50) { // ambush: hang still and let the lure work
          this.setMove(c, A.feed, c.x, c.y, 8);
          return true;
        }
        { const [x, y] = this.wanderTarget(c); this.setMove(c, A.feed, x, y, 40); }
        return true;
      case 'grazer':
        if (ctx.patch) { this.setMove(c, A.feed, ctx.patch.x, ctx.patch.y, 85); return true; }
        break;
      case 'scavenger':
        if (ctx.corpse) { this.setMove(c, A.feed, ctx.corpse.x, ctx.corpse.y, 70); return true; }
        break;
      default: break;
    }
    if (ctx.lure) { this.setMove(c, A.feed, ctx.lure.x, ctx.lure.y, 45, null); return true; }
    if (g.diet === 'filter' || g.diet === 'scavenger') {
      // drift to the richest nearby plankton, biased to preferred depth
      const by = this.bandY(sp, xu);
      const reach = Math.min(3, 1 + (g.senseR / 70 | 0));
      const pc = (xu / PC) | 0, pr = (yu / PC) | 0;
      let best = -1e9, bx = xu, byy = yu;
      for (let dr = -reach; dr <= reach; dr++) for (let dc = -reach; dc <= reach; dc++) {
        const r = pr + dr, cc = pc + dc;
        if (r < 0 || cc < 0 || r >= 32 || cc >= 20) continue;
        const cy = r * PC + 25, cx = cc * PC + 25;
        const v = env.plankton[r * 20 + cc] - Math.max(0, Math.abs(cy - by) - 150) * 12 - (Math.abs(dr) + Math.abs(dc)) * 60;
        if (v > best) { best = v; bx = cx; byy = cy; }
      }
      const here = env.plankton[env.pIndex(xu, yu)];
      this.setMove(c, A.feed, bx * FP, byy * FP, here * 2 < best ? 75 : 35);
      return true;
    }
    const [x, y] = this.wanderTarget(c);
    this.setMove(c, A.feed, x, y, 45);
    return true;
  }

  findHide(c) {
    const env = this.env, xu = c.x >> 4, yu = c.y >> 4, R = c.g.senseR;
    let best = null, bd = 1e18;
    for (let dy = -R; dy <= R; dy += 25) for (let dx = -R; dx <= R; dx += 25) {
      const x = xu + dx, y = yu + dy;
      if (!env.solidU(x, y) || x < 0 || x >= W || y >= H) continue;
      const d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = [x - Math.sign(dx) * 14, y - Math.sign(dy) * 14]; }
    }
    return best ? [best[0] * FP, best[1] * FP] : null;
  }

  findLand(c) {
    const env = this.env, xu = c.x >> 4, R = c.g.senseR * 2;
    let best = null, bd = 1e9;
    for (let dx = -R; dx <= R; dx += 10) {
      const x = xu + dx;
      if (x < 5 || x >= W - 5) continue;
      const col = env.col(x);
      if (env.waterTop[col] < env.groundY[col]) continue; // still water there
      if (Math.abs(dx) < bd) { bd = Math.abs(dx); best = [x * FP, (env.groundY[col] - 8) * FP]; }
    }
    return best;
  }

  findWater(c) {
    const env = this.env, xu = c.x >> 4, R = 400;
    let best = null, bd = 1e9;
    for (let dx = -R; dx <= R; dx += 10) {
      const x = xu + dx;
      if (x < 5 || x >= W - 5) continue;
      const col = env.col(x);
      if (env.waterTop[col] >= env.groundY[col] - 10) continue;
      if (Math.abs(dx) < bd) { bd = Math.abs(dx); best = [x * FP, ((env.waterTop[col] + env.groundY[col]) >> 1) * FP]; }
    }
    return best;
  }

  // ---------- per-tick action, movement, metabolism ----------
  act(c) {
    const g = c.g, env = this.env, sp = this.species[c.sp];
    c.px = c.x; c.py = c.y;
    if (c.atk > 0) c.atk--;
    if (c.startle > 0) c.startle--;
    if (c.cd > 0) c.cd--;
    let dvx = 0, dvy = 0, spd = c.spd;
    switch (c.act) {
      case A.hunt:
      case A.flee:
        if (c.tgt && !c.tgt.dead) {
          if (c.act === A.hunt) {
            c.tx = c.tgt.x; c.ty = c.tgt.y;
            const ddx = c.tx - c.x, ddy = c.ty - c.y;
            if (ddx * ddx + ddy * ddy < 45 * 45 * 256) spd = (g.maxSpd * 3) >> 1; // lunge
          }
          else { c.tx = c.x + (c.x - c.tgt.x) * 4; c.ty = c.y + (c.y - c.tgt.y) * 4; }
        } else if (c.act === A.hunt) { c.act = A.feed; spd = c.spd = (g.maxSpd * 40) / 100 | 0; }
        break;
      case A.school: {
        const cx = c.kx - c.x, cy = c.ky - c.y;
        const cl = isqrt(cx * cx + cy * cy) || 1;
        let sx = c.kvx + ((cx * spd) / cl / 2) | 0, sy = c.kvy + ((cy * spd) / cl / 2) | 0;
        if (cl < 14 * FP) { sx = -sx >> 1; sy = -sy >> 1; }
        // the school as a whole still steers toward food (or away from the threat)
        const fx = (c.fx | 0) - c.x, fy = (c.fy | 0) - c.y;
        const fl = isqrt(fx * fx + fy * fy) || 1;
        sx += Math.trunc((fx * spd) / fl); sy += Math.trunc((fy * spd) / fl);
        c.tx = c.x + sx * 8; c.ty = c.y + sy * 8;
        break;
      }
      case A.rest:
        spd = 0;
        break;
      default: break;
    }
    if (spd > 0) {
      const dx = c.tx - c.x, dy = c.ty - c.y;
      const len = isqrt(dx * dx + dy * dy);
      if (len > 2 * FP) {
        const s = len < spd * 6 ? Math.max(2, (spd * len) / (spd * 6) | 0) : spd;
        dvx = Math.trunc((dx * s) / len); dvy = Math.trunc((dy * s) / len);
      }
    }
    if ((dvx || dvy) && this.blocked(c, dvx, dvy)) {
      // obstacle avoidance: probe rotated headings, remember the chosen side for a while
      const side = c.det || (this.rng.int(2) ? 1 : -1);
      let found = false;
      for (const k of ROTS) {
        const cs = ROT_C[k], sn = ROT_S[k] * side;
        const rx = Math.trunc((dvx * cs - dvy * sn) / 1000), ry = Math.trunc((dvx * sn + dvy * cs) / 1000);
        if (!this.blocked(c, rx, ry)) { dvx = rx; dvy = ry; found = true; break; }
      }
      c.det = found ? side : -side;
    } else if (c.det && this.tick % 40 === 0) c.det = 0;
    const a = g.accel;
    c.vx += Math.max(-a, Math.min(a, dvx - c.vx));
    c.vy += Math.max(-a, Math.min(a, dvy - c.vy));

    // water / air physics
    const xu = c.x >> 4, yu = c.y >> 4;
    const inWater = env.isWaterU(xu, yu);
    if (!inWater) {
      const grounded = env.solidU(xu, yu + Math.max(4, g.radius >> 1));
      if (!grounded) c.vy += 4; // gravity
      else if (c.vy > 0) c.vy = 0;
      if (g.amphib === 0) { c.vx = (c.vx * 3) >> 2; }
      c.strand++;
    } else if (c.strand > 0) c.strand = Math.max(0, c.strand - 4);

    // move with collision
    let nx = c.x + c.vx, ny = c.y + c.vy;
    if (!this.passable(g, nx >> 4, ny >> 4, inWater)) {
      if (this.passable(g, nx >> 4, (ny >> 4) - 6, inWater) && !inWater) { ny = ny - 6 * FP; c.vy = 0; } // climb a step on land
      else if (this.passable(g, nx >> 4, c.y >> 4, inWater)) { ny = c.y; c.vy = 0; }
      else if (this.passable(g, c.x >> 4, ny >> 4, inWater)) { nx = c.x; c.vx = 0; }
      else { nx = c.x; ny = c.y; c.vx = -c.vx >> 1; c.vy = -c.vy >> 1; c.wt = 0; }
    }
    c.x = Math.max(4 * FP, Math.min((W - 4) * FP, nx));
    c.y = Math.max(4 * FP, Math.min((H - 4) * FP, ny));
    // tide can leave creatures embedded in nothing; if inside solid, push up
    if (env.solidU(c.x >> 4, c.y >> 4)) c.y -= 8 * FP;

    // hide state
    if (c.act === A.hide) {
      const d = Math.abs(c.tx - c.x) + Math.abs(c.ty - c.y);
      if (d < 24 * FP) { c.hidden = 1; c.vx = 0; c.vy = 0; }
    } else c.hidden = 0;

    // metabolism
    const v2 = c.vx * c.vx + c.vy * c.vy;
    let up = g.upkeep + ((g.M * v2) / 320 | 0);
    if (this.metab !== 100) up = (up * this.metab) / 100 | 0; // cold deep water slows every metabolism
    if (c.age < g.maturity) up >>= 1;
    if (c.act === A.rest || c.hidden) up = (up * 70) / 100 | 0;
    // pressure/temperature adaptation: living far from your preferred depth is costly
    if (this.tick % 10 === c.id % 10) c.off = Math.abs(this.bandY(sp, c.x >> 4) - (c.y >> 4)) > 220 ? 1 : 0;
    if (c.off && inWater) up += up >> 1;
    c.e -= up;

    // feeding
    const cur = sp.cur;
    const xu2 = c.x >> 4, yu2 = c.y >> 4;
    if (c.act !== A.hide && g.filterRate && env.isWaterU(xu2, yu2)) {
      const pi = env.pIndex(xu2, yu2);
      let take = Math.min((env.plankton[pi] * (4 + g.M)) >> 9, c.act === A.rest || c.act === A.flee ? g.filterRate >> 1 : g.filterRate);
      take = Math.min(take, g.maxE - c.e);
      if (take > 0) { env.plankton[pi] -= take; c.e += take; cur.food.pl += take; }
    }
    if (g.grazeRate && c.act !== A.flee && c.act !== A.hide) {
      for (const p of env.patches) {
        const dx = p.x - c.x, dy = p.y - c.y;
        if (Math.abs(dx) > p.r || Math.abs(dy) > p.r) continue;
        if (dx * dx + dy * dy > p.r * p.r) continue;
        const take = Math.min(Math.trunc((g.grazeRate * p.amt) / (p.amt + (p.cap >> 2))), g.maxE - c.e);
        if (take > 0) { p.amt -= take; c.e += take; cur.food.pa += take; }
        break;
      }
    }
    if (g.scavRate && c.act !== A.flee) {
      const reach = (g.radius + 10) * FP;
      for (const k of this.corpses) {
        const dx = k.x - c.x, dy = k.y - c.y;
        if (Math.abs(dx) > reach + (k.big ? 60 * FP : 0) || Math.abs(dy) > reach + (k.big ? 30 * FP : 0)) continue;
        const take = Math.min(k.e, g.scavRate, g.maxE - c.e);
        if (take > 0) {
          k.e -= take; c.e += take; cur.food.co += take;
          if (k.sp >= 0) this.foodFrom[c.sp][k.sp] += take;
        }
        break;
      }
    }
    if (c.act === A.hunt && c.tgt && !c.tgt.dead) {
      if (c.atk === 0) this.tryAttack(c, c.tgt);
      if (++c.chase > 90 && c.atk < 30) { c.atk = 70; c.chase = 0; c.act = A.feed; c.spd = (g.maxSpd * 40) / 100 | 0; c.tx = c.x; c.ty = c.y; } // give up a hopeless chase
    } else c.chase = 0;

    // heat from vents
    if (env.vents.length && g.armour < 2) {
      for (const v of env.vents) {
        const dx = v.x - c.x, dy = v.y - c.y;
        if (dx * dx + dy * dy < 55 * 55 * 256) { c.e -= g.M * 30; if (c.e <= 0) { this.kill(c, DEATH.heat); return; } }
      }
    }

    if (c.hp < 1000) c.hp += 3;
    c.age++;
    if (c.e <= 0) this.kill(c, DEATH.starve);
    else if (c.age >= g.maxAge) this.kill(c, DEATH.old);
    else if (c.strand > g.strandLimit) this.kill(c, DEATH.strand);
  }

  tryAttack(h, p) {
    const dx = p.x - h.x, dy = p.y - h.y;
    const reach = (h.g.radius + p.g.radius + 6) * FP;
    if (dx * dx + dy * dy > reach * reach) return;
    h.atk = 24; this.attempts = (this.attempts || 0) + 1;
    let chance = 260 + (h.g.bite - p.g.def) * 45 + (h.g.maxSpd - p.g.maxSpd) * 10;
    if (p.close >= 4) chance = (chance * 55) / 100 | 0; // confusion effect of schools
    if (p.startle > 0) chance = (chance * 80) / 100 | 0;
    chance = Math.max(50, Math.min(800, chance));
    // deterministic wounds instead of a coin flip: outcomes follow from stats, not luck
    p.hp -= chance + 300;
    if (p.hp <= 0) {
      h.atk = 140; // handling time: digesting
      const gain = Math.min(h.g.maxE - h.e, p.g.M * 15000 + (Math.max(0, p.e) / 2 | 0));
      h.e += Math.max(0, gain);
      const hs = this.species[h.sp];
      hs.cur.food.pr += gain;
      this.foodFrom[h.sp][p.sp] += gain;
      this.killsBy[h.sp][p.sp]++;
      const ps = this.species[p.sp];
      ps.cur.eatenBy[h.sp] = (ps.cur.eatenBy[h.sp] || 0) + 1;
      this.kill(p, DEATH.eaten);
    } else {
      p.startle = 60;
      p.tgt = h;
    }
  }

  kill(c, cause) {
    if (c.dead) return;
    c.dead = cause;
    const sp = this.species[c.sp];
    sp.cur.d[cause]++;
    sp.pop--;
    if (this.fx && this.fx.length < 200) this.fx.push({ x: c.x, y: c.y, type: cause === DEATH.eaten ? 'kill' : 'death' });
    const e = cause === DEATH.eaten ? c.g.M * 1500 : c.g.M * 4000;
    this.corpses.push({ x: c.x, y: c.y, e, M: c.g.M, sp: c.sp, big: 0 });
  }

  record() {
    const pops = new Array(this.n).fill(0), bio = new Array(this.n).fill(0), en = new Array(this.n).fill(0);
    for (const c of this.creatures) { if (c.dead) continue; pops[c.sp]++; bio[c.sp] += c.g.M; en[c.sp] += c.e; }
    for (const c of this.born) { pops[c.sp]++; bio[c.sp] += c.g.M; }
    const rec = { t: this.tick, sp: [] };
    for (const sp of this.species) {
      sp.pop = pops[sp.idx];
      if (sp.pop > sp.peak) sp.peak = sp.pop;
      if (sp.pop === 0 && sp.alive) { sp.alive = false; sp.extinctAt = this.tick; }
      rec.sp.push({ pop: pops[sp.idx], bio: bio[sp.idx], en: pops[sp.idx] ? (en[sp.idx] / pops[sp.idx]) | 0 : 0, ...sp.cur });
      sp.cur = newStats();
    }
    rec.plankton = 0;
    for (let i = 0; i < this.env.plankton.length; i += 1) rec.plankton += this.env.plankton[i];
    rec.patches = 0;
    for (const p of this.env.patches) rec.patches += p.amt;
    rec.corpses = this.corpses.length;
    rec.level = this.env.level;
    this.history.push(rec);
  }

  // ---------- snapshots for replay ----------
  snapshot() {
    return {
      tick: this.tick, rng: this.rng.s, nextId: this.nextId,
      // everything by value: targets and patches by id/index, newborns not yet merged included
      creatures: this.creatures.concat(this.born).map((c) => ({
        ...c, g: c.g.key, gt: TRAITS.map((k) => c.g[k]), born: this.born.includes(c) ? 1 : 0,
        tgt: c.tgt ? (c.tgt.dead ? { id: c.tgt.id, x: c.tgt.x, y: c.tgt.y, dead: c.tgt.dead, sp: c.tgt.sp } : c.tgt.id) : 0,
        patch: c.patch ? this.env.patches.indexOf(c.patch) : -1,
      })),
      corpses: this.corpses.map((k) => ({ ...k })),
      plankton: this.env.plankton.slice(), patches: this.env.patches.map((p) => p.amt),
      waterTop: this.env.waterTop.slice(), level: this.env.level, pcap: this.env.pcap.slice(),
      pops: this.species.map((s) => [s.pop, s.alive, s.extinctAt, s.peak]),
    };
  }

  restore(s) {
    this.tick = s.tick; this.rng.s = s.rng; this.nextId = s.nextId;
    const byId = new Map();
    const all = s.creatures.map((o) => {
      const t = {};
      TRAITS.forEach((k, i) => (t[k] = o.gt[i]));
      const c = { ...o, g: derive(t, this.species[o.sp].def.diet), patch: o.patch >= 0 ? this.env.patches[o.patch] : null };
      delete c.gt;
      byId.set(c.id, c);
      return c;
    });
    for (const c of all) c.tgt = !c.tgt ? null : typeof c.tgt === 'object' ? { ...c.tgt } : byId.get(c.tgt) || null;
    this.creatures = all.filter((c) => !c.born);
    this.born = all.filter((c) => c.born);
    for (const c of all) delete c.born;
    this.corpses = s.corpses.map((k) => ({ ...k }));
    this.env.plankton.set(s.plankton);
    s.patches.forEach((a, i) => (this.env.patches[i].amt = a));
    this.env.waterTop.set(s.waterTop); this.env.level = s.level; this.env.pcap.set(s.pcap);
    s.pops.forEach(([p, a, e, pk], i) => { const sp = this.species[i]; sp.pop = p; sp.alive = a; sp.extinctAt = e; sp.peak = pk; sp.cur = newStats(); });
  }

  /** Hash of full state, for determinism tests. */
  checksum() {
    let h = 2166136261 >>> 0;
    const mix = (v) => { h ^= v & 0xffffffff; h = Math.imul(h, 16777619) >>> 0; };
    mix(this.tick); mix(this.rng.s);
    for (const c of this.creatures) { mix(c.id); mix(c.x); mix(c.y); mix(c.e); mix(c.act); }
    for (let i = 0; i < this.env.plankton.length; i += 7) mix(this.env.plankton[i]);
    return h >>> 0;
  }
}
