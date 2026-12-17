// Biome online layer: shared weekly world + global leaderboards. Optional: the game runs fully
// offline without it. Storage: one KV namespace (binding BIOME).
//
//   POST /species            { week, code, name }        add a species to that week's shared pool
//   GET  /world/:week                                     seed, biome and pooled species for the week
//   POST /score              { arena, code, player, name, score, seed }
//   GET  /leaderboard/:arena                              top 20
//
// Anti-cheat: with VERIFY = "1" the Worker ignores the client's score and re-runs the
// deterministic simulation itself from the share code (needs the paid Workers CPU limit;
// a run costs 0.1–0.6 s of CPU). Without it, scores are only range-checked.
import { Sim } from '../../src/sim/sim.js';
import { decodeSpecies, encodeSpecies, sanitizeSpecies } from '../../src/sim/species.js';
import { CONDITIONS, ACTIONS } from '../../src/sim/rules.js';
import { score } from '../../src/sim/analysis.js';
import { BIOMES, ARENAS, biomeById } from '../../src/data/biomes.js';
import { GHOSTS } from '../../src/data/journal.js';
import { hashStr } from '../../src/sim/rng.js';

const RUN_TICKS = 3600;
const POOL_MAX = 60;      // species kept per week
const BOARD_MAX = 100;    // entries kept per arena
const RATE = { species: 6, score: 20, read: 120 }; // per IP per minute
const WEEK_RE = /^\d{4}-W\d{2}$/;
const ARENA_RE = /^(weekly-\d{4}-W\d{2}|[a-z-]{3,24})$/;

const json = (body, status = 200, env) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'access-control-allow-origin': env?.ALLOW_ORIGIN || '*',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-allow-headers': 'content-type',
      'cache-control': 'no-store',
    },
  });

async function limited(env, ip, kind) {
  const key = `rl:${kind}:${ip}:${Math.floor(Date.now() / 60000)}`;
  const n = +(await env.BIOME.get(key)) || 0;
  if (n >= RATE[kind]) return true;
  await env.BIOME.put(key, String(n + 1), { expirationTtl: 120 });
  return false;
}

const clean = (s, n = 24) => String(s ?? '').replace(/[^\p{L}\p{N} '\-.]/gu, '').trim().slice(0, n);

/** The week's world is a pure function of the week id plus whatever species were pooled. */
function weekWorld(week) {
  const h = hashStr(week);
  const ocean = BIOMES.filter((b) => !b.land);
  return { seed: h >>> 0, biome: ocean[h % ocean.length].id };
}

function decode(code) {
  const sp = decodeSpecies(code, CONDITIONS, ACTIONS);
  return sp ? sanitizeSpecies(sp) : null;
}

function playerCount(p) {
  const M = 2 + p.traits.size * 2;
  const base = { filter: 40, grazer: 28, hunter: 8, scavenger: 14 }[p.diet];
  return Math.max(4, Math.round((base * 6) / (M + 4)));
}

/** Re-run a ranked session exactly as the client does and return the authoritative score. */
async function simulate(env, arena, sp) {
  let biome, bots, seed;
  if (arena.startsWith('weekly-')) {
    const week = arena.slice(7);
    const w = weekWorld(week);
    const pool = JSON.parse((await env.BIOME.get('pool:' + week)) || '[]');
    biome = biomeById(w.biome);
    seed = w.seed;
    const ghosts = pool.slice(0, 5).map((x) => decode(x.code)).filter(Boolean).map((g) => ({ ...g, name: ('Ghost · ' + g.name).slice(0, 24), ghost: true, count: 14 }));
    bots = [...biome.bots(), ...ghosts];
  } else {
    const a = ARENAS.find((x) => x.id === arena);
    if (!a) return null;
    biome = biomeById(a.biome);
    seed = a.seed;
    bots = [...a.bots(), ...(GHOSTS[a.id] ? [{ ...GHOSTS[a.id], ghost: true }] : [])];
  }
  const player = { ...sp, count: playerCount(sp) };
  const sim = new Sim({ biome, species: [player, ...bots], seed, duration: RUN_TICKS });
  while (!sim.done()) sim.step();
  return score(sim, 0).total;
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return json({}, 204, env);
    const url = new URL(req.url);
    const ip = req.headers.get('cf-connecting-ip') || 'anon';
    const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    try {
      if (req.method === 'GET' && parts[0] === 'world' && WEEK_RE.test(parts[1] || '')) {
        if (await limited(env, ip, 'read')) return json({ error: 'slow down' }, 429, env);
        const week = parts[1];
        const pool = JSON.parse((await env.BIOME.get('pool:' + week)) || '[]');
        return json({ week, ...weekWorld(week), species: pool.map((x) => ({ code: x.code, name: x.name })) }, 200, env);
      }

      if (req.method === 'GET' && parts[0] === 'leaderboard' && ARENA_RE.test(parts[1] || '')) {
        if (await limited(env, ip, 'read')) return json({ error: 'slow down' }, 429, env);
        const board = JSON.parse((await env.BIOME.get('board:' + parts[1])) || '[]');
        return json({ arena: parts[1], entries: board.slice(0, 20) }, 200, env);
      }

      if (req.method === 'POST' && (parts[0] === 'species' || parts[0] === 'score')) {
        const len = +(req.headers.get('content-length') || 0);
        if (len > 4096) return json({ error: 'too large' }, 413, env);
        const body = await req.json().catch(() => null);
        if (!body || typeof body !== 'object') return json({ error: 'bad json' }, 400, env);
        const sp = decode(body.code);
        if (!sp) return json({ error: 'invalid species code' }, 400, env);
        const code = encodeSpecies(sp, CONDITIONS, ACTIONS); // canonical form

        if (parts[0] === 'species') {
          if (!WEEK_RE.test(body.week || '')) return json({ error: 'bad week' }, 400, env);
          if (await limited(env, ip, 'species')) return json({ error: 'slow down' }, 429, env);
          const key = 'pool:' + body.week;
          let pool = JSON.parse((await env.BIOME.get(key)) || '[]');
          if (!pool.some((x) => x.code === code)) pool.push({ code, name: clean(body.name) || sp.name, at: Date.now() });
          // The first 5 species of a week are its fixed ghosts (so a score can be re-simulated against
          // exactly the world the player saw); after that keep the newest.
          if (pool.length > POOL_MAX) pool = [...pool.slice(0, 5), ...pool.slice(pool.length - (POOL_MAX - 5))];
          await env.BIOME.put(key, JSON.stringify(pool), { expirationTtl: 60 * 60 * 24 * 21 });
          return json({ ok: true, size: Math.min(pool.length, POOL_MAX) }, 200, env);
        }

        // score
        const arena = String(body.arena || '');
        if (!ARENA_RE.test(arena)) return json({ error: 'bad arena' }, 400, env);
        if (await limited(env, ip, 'score')) return json({ error: 'slow down' }, 429, env);
        let total = body.score | 0;
        if (env.VERIFY === '1') {
          const real = await simulate(env, arena, sp);
          if (real == null) return json({ error: 'unknown arena' }, 400, env);
          total = real;
        } else if (!(total >= 0 && total <= 1000)) return json({ error: 'bad score' }, 400, env);

        const key = 'board:' + arena;
        const board = JSON.parse((await env.BIOME.get(key)) || '[]');
        const player = clean(body.player, 16) || 'anon';
        const entry = { player, name: clean(body.name) || sp.name, score: total, code, date: new Date().toISOString().slice(0, 10), verified: env.VERIFY === '1' };
        // one entry per player+species code: keep the best
        const i = board.findIndex((e) => e.player === player && e.code === code);
        if (i >= 0 && board[i].score >= total) return json({ ok: true, rank: i + 1, score: board[i].score }, 200, env);
        if (i >= 0) board.splice(i, 1);
        board.push(entry);
        board.sort((a, b) => b.score - a.score);
        const kept = board.slice(0, BOARD_MAX);
        await env.BIOME.put(key, JSON.stringify(kept));
        const rank = kept.indexOf(entry) + 1;
        return json({ ok: true, rank: rank || null, score: total }, 200, env);
      }
      return json({ error: 'not found' }, 404, env);
    } catch (e) {
      return json({ error: 'server error' }, 500, env);
    }
  },
};
