// Biome: application shell, game loop and screens.
import { Sim, TPS, ACT_NAMES, DEATH_NAMES } from '../sim/sim.js';
import { score, events, speciesReport, insights, dependents, fmtTime } from '../sim/analysis.js';
import { derive, canEatStats, blankSpecies, sanitizeSpecies, traitCost, encodeSpecies, decodeSpecies, TRAITS, TRAIT_MAX, TRAIT_COST, TRAIT_INFO, DIETS, DIET_INFO, DEPTHS, DEPTH_INFO, BUDGET } from '../sim/species.js';
import { CONDITIONS, ACTIONS, COND_INFO, ACT_INFO } from '../sim/rules.js';
import { BIOMES, ARENAS, biomeById, unlocksFor, FULL_UNLOCKS, isoWeek } from '../data/biomes.js';
import { BOTS, bot } from '../data/bots.js';
import { JOURNAL, JOURNAL_ORDER, GHOSTS } from '../data/journal.js';
import { hashStr, Rng } from '../sim/rng.js';
import { Renderer } from '../render/renderer.js';
import { Preview, thumb } from '../render/preview.js';
import { drawGraph } from './graph.js';
import { h, btn, stars, sheet, toast, confirmSheet } from './dom.js';
import * as store from '../store.js';
import * as net from '../net.js';

const VERSION = '1.0.1';
const RUN_TICKS = 3600; // 3 minutes of sim time per scored run
const ui = document.getElementById('ui');
const canvas = document.getElementById('world');
const S = store.load();
const R = new Renderer(canvas, { quality: S.settings.quality });

// ---------------- game loop ----------------
const loop = {
  sim: null, speed: 1, paused: false, acc: 0, last: performance.now(),
  onTick: null, follow: null, ambient: false,
};

function frame(now) {
  const dt = Math.min(0.1, (now - loop.last) / 1000);
  loop.last = now;
  const sim = loop.sim;
  let alpha = 1;
  if (sim && !loop.paused && !sim.done()) {
    loop.acc += dt * TPS * loop.speed;
    let steps = 0;
    const maxSteps = loop.speed >= 8 ? 60 : 30;
    const budget = performance.now() + 11; // never let the sim starve the renderer on a slow phone
    while (loop.acc >= 1 && steps < maxSteps && !sim.done() && (steps < 2 || performance.now() < budget)) {
      sim.step();
      loop.acc -= 1;
      steps++;
      if (loop.onTick) loop.onTick(sim);
    }
    if (steps >= maxSteps) loop.acc = 0;
    alpha = loop.speed <= 2 ? Math.min(1, loop.acc) : 1;
  }
  if (loop.follow && !loop.follow.dead) {
    R.cam.x += (loop.follow.x / 16 - R.cam.x) * 0.12;
    R.cam.y += (loop.follow.y / 16 - R.cam.y) * 0.12;
    R.clampCam();
  }
  if (loop.ambient && sim && sim.creatures.length) {
    // the title camera drifts toward where the life is
    if (!loop.focus || sim.tick % 120 === 0) {
      let sx = 0, sy = 0, n = 0;
      for (const c of sim.creatures) if (!c.dead) { sx += c.x; sy += c.y; n++; }
      if (n) loop.focus = [sx / n / 16, sy / n / 16];
    }
    R.cam.x += (loop.focus[0] - R.cam.x) * 0.004;
    R.cam.y += (loop.focus[1] - R.cam.y) * 0.004;
    R.clampCam();
  }
  R.render(alpha, S.settings.reduceMotion ? 0 : dt);
  if (loop.ambient && sim && (sim.creatures.length < 15 || sim.tick > 20000)) startAmbient();
  requestAnimationFrame(frame);
}

function runSim(sim, hues, highlight = -1) {
  loop.sim = sim;
  loop.acc = 0;
  loop.follow = null;
  sim.fx = [];
  R.setSim(sim, hues);
  R.highlight = S.settings.markers ? highlight : -1;
}

function startAmbient() {
  const b = biomeById(['twilight', 'kelp', 'drift', 'vents', 'blue'][Math.floor(Math.random() * 5)]);
  const sp = b.bots();
  const sim = new Sim({ biome: b, species: sp, seed: (Math.random() * 1e9) | 0, duration: 1e9 });
  runSim(sim, sp.map((s) => s.hue));
  loop.ambient = true;
  loop.speed = 1;
  loop.paused = false;
  loop.onTick = null;
  R.resetCam();
  R.cam.zoom = 1.6;
  loop.focus = null;
  let sx = 0, sy = 0;
  for (const c of sim.creatures) { sx += c.x; sy += c.y; }
  R.cam.x = sx / Math.max(1, sim.creatures.length) / 16;
  R.cam.y = sy / Math.max(1, sim.creatures.length) / 16;
  R.clampCam();
}

window.addEventListener('resize', () => R.resize());

// ---------------- gestures on the world canvas ----------------
const touches = new Map();
let gesture = null, lastTap = 0;
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now() });
  if (touches.size === 2) {
    const [a, b] = [...touches.values()];
    gesture = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
  }
});
canvas.addEventListener('pointermove', (e) => {
  const p = touches.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (touches.size === 2 && gesture) {
    const [a, b] = [...touches.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    R.zoomAt(d / gesture.d, (a.x + b.x) / 2, (a.y + b.y) / 2);
    gesture.d = d;
  } else if (touches.size === 1 && Math.hypot(p.x - p.x0, p.y - p.y0) > 6) {
    loop.follow = null;
    R.pan(dx, dy);
  }
});
const endTouch = (e) => {
  const p = touches.get(e.pointerId);
  touches.delete(e.pointerId);
  if (touches.size < 2) gesture = null;
  if (!p || touches.size) return;
  const moved = Math.hypot(p.x - p.x0, p.y - p.y0);
  if (moved < 8 && performance.now() - p.t0 < 350) {
    const now = performance.now();
    if (now - lastTap < 300) { R.resetCam(); loop.follow = null; lastTap = 0; return; }
    lastTap = now;
    canvas.dispatchEvent(new CustomEvent('worldtap', { detail: { x: e.clientX, y: e.clientY } }));
  }
};
canvas.addEventListener('pointerup', endTouch);
canvas.addEventListener('pointercancel', endTouch);
canvas.addEventListener('wheel', (e) => { e.preventDefault(); R.zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX, e.clientY); }, { passive: false });

// ---------------- router ----------------
let current = null;
function show(name, params = {}) {
  if (current?.cleanup) current.cleanup();
  ui.replaceChildren();
  const fn = SCREENS[name];
  current = { name, params, cleanup: null };
  const res = fn(params) || {};
  const el = res.el || res;
  current.cleanup = res.cleanup || null;
  ui.append(el);
  if (el.scrollTo) el.scrollTo(0, 0);
}

// ---------------- helpers ----------------
const clone = (o) => JSON.parse(JSON.stringify(o));
const cleared = () => Object.keys(S.campaign).filter((k) => S.campaign[k] > 0);
const campaignUnlocks = () => unlocksFor(cleared());
const DEPTH_LABEL = { surface: 'Surface', twilight: 'Twilight', deep: 'Deep', floor: 'Seabed' };

function topbar(title, back, extra = null) {
  return h('div', { class: 'topbar' }, back ? h('button', { class: 'btn icon ghost', onclick: back, 'aria-label': 'Back' }, '‹') : null, h('h1', {}, title), extra);
}

function statsFor(spec) {
  const g = derive(spec.traits, spec.diet);
  return {
    g,
    rows: [
      ['Mass', g.M],
      ['Speed', Math.round((g.maxSpd * TPS) / 16)],
      ['Upkeep/s', ((g.upkeep * TPS) / 1000).toFixed(1)],
      ['Reserve', Math.round(g.maxE / 1000)],
      ['Starves in', Math.round(g.maxE / (g.upkeep * TPS)) + 's'],
      ['Senses', g.senseR],
      [spec.diet === 'hunter' ? 'Bite' : 'Defence', spec.diet === 'hunter' ? g.bite : g.def],
      ['Litter', `${g.litter} / ${Math.round(g.breedCd / TPS)}s`],
      ['Lifespan', Math.round(g.maxAge / TPS) + 's'],
    ],
  };
}

/** Read the world: who eats you, whom you eat, who competes with you. */
function worldRead(spec, bots, biome) {
  const me = derive(spec.traits, spec.diet);
  const threats = [], prey = [], rivals = [], warnings = [];
  for (const b of bots) {
    const g = derive(b.traits, b.diet);
    if (canEatStats(g, me)) threats.push({ b, faster: g.maxSpd > me.maxSpd });
    if (canEatStats(me, g)) prey.push({ b, faster: g.maxSpd > me.maxSpd });
    if (b.diet === spec.diet && Math.abs(DEPTHS.indexOf(b.depth) - DEPTHS.indexOf(spec.depth)) <= 1) rivals.push({ b });
  }
  if (biome?.vents?.length && me.armour < 2) warnings.push('Vents will boil you: you need armour 2 or more to feed near them.');
  if (biome?.tide && me.amphib === 0 && (spec.depth === 'surface' || spec.diet === 'grazer')) warnings.push('The tide strands anything without lungs that lingers in the shallows.');
  if (spec.diet === 'hunter' && !prey.length) warnings.push('Nothing here is small or soft enough for you to eat.');
  if (spec.diet === 'grazer' && biome && !(biome.patches?.length || biome.vents?.length)) warnings.push('There are no grazing patches in this biome.');
  if (spec.diet === 'scavenger' && biome && !bots.some((b) => b.diet === 'hunter') && !biome.whaleFall) warnings.push('Few things die violently here, so carcasses will be scarce.');
  const lands = biome?.patches?.filter((p) => p.land).length;
  if (lands && spec.diet === 'grazer' && me.amphib === 0) warnings.push('Some of the richest patches here are on land. You need lungs to reach them.');
  return { threats, prey, rivals, warnings };
}

function speciesCard(spec, extra = null, onclick = null) {
  const g = derive(spec.traits, spec.diet);
  const card = h('div', { class: 'card', onclick, style: onclick ? { cursor: 'pointer' } : null },
    thumb(spec),
    h('div', { class: 'body' },
      h('div', { class: 'row' }, h('span', { class: 'dot', style: { color: `hsl(${spec.hue},90%,60%)`, background: `hsl(${spec.hue},90%,60%)` } }), h('h3', { style: { margin: 0, flex: 1 } }, spec.name), extra),
      h('div', { class: 'small muted' }, `${DIET_INFO[spec.diet].label} · ${DEPTH_LABEL[spec.depth]}${spec.count ? ` · ×${spec.count}` : ''}`),
      h('div', { class: 'mini-bars' }, ...['size', 'speed', 'armour', 'sense', 'breed', 'lifespan', 'glow', 'amphib'].filter((k) => g[k] > 0).map((k) => h('span', {}, `${TRAIT_INFO[k].label} `, h('b', {}, g[k]))))));
  return card;
}

function shareSheet(spec) {
  const code = encodeSpecies(spec, CONDITIONS, ACTIONS);
  sheet(ui, 'Share code', (sh) => {
    sh.append(h('p', { class: 'muted small' }, 'Anyone can import this code to get your exact species.'), h('div', { class: 'code' }, code),
      h('div', { class: 'row', style: { marginTop: '10px' } },
        h('button', { class: 'btn primary', style: { flex: 1 }, onclick: async (e) => { try { await navigator.clipboard.writeText(code); e.target.closest('button').textContent = 'Copied ✓'; } catch { e.target.closest('button').textContent = 'Select the code to copy'; } } }, 'Copy'),
        navigator.share ? h('button', { class: 'btn', style: { flex: 1, textAlign: 'center' }, onclick: () => navigator.share({ title: `Biome species: ${spec.name}`, text: code }).catch(() => {}) }, 'Share…') : null));
  });
}

function importSheet(onDone) {
  sheet(ui, 'Import a species', (sh, close) => {
    const ta = h('textarea', { rows: 3, placeholder: 'Paste a BIO1-… code' });
    const msg = h('p', { class: 'small' });
    sh.append(ta, msg, h('button', { class: 'btn primary', style: { width: '100%', marginTop: '8px' }, onclick: () => {
      const sp = decodeSpecies(ta.value, CONDITIONS, ACTIONS);
      if (!sp) { msg.textContent = 'That code is not valid, or it is damaged.'; msg.style.color = 'var(--bad)'; return; }
      const saved = store.upsertSpecies(sp);
      close();
      onDone?.(saved);
    } }, 'Import'));
  });
}

// ---------------- session (what the player is about to play) ----------------
let session = null; // { mode, biome, arena?, bots, seed, unlocks, draft, title, duration, ghosts }

function newSession(mode, opts) {
  session = { mode, ...opts, draft: opts.draft || clone(S.library[0] || { ...blankSpecies(), name: 'Firstlight' }) };
  conformDraft();
}

function conformDraft() {
  const u = session.unlocks, d = session.draft;
  if (!u.diets.includes(d.diet)) d.diet = u.diets[0];
  for (const k of TRAITS) if (!u.traits.includes(k)) d.traits[k] = 0;
  d.rules = d.rules.filter((r) => u.conds.includes(r.c) && u.acts.includes(r.a)).slice(0, u.slots);
  while (traitCost(d.traits) > BUDGET) {
    const k = TRAITS.slice().reverse().find((t) => d.traits[t] > 0);
    d.traits[k]--;
  }
}

// ======================================================================
const SCREENS = {
  // ---------------- title ----------------
  title() {
    if (!loop.ambient) startAmbient();
    const el = h('div', { class: 'screen passthru' },
      h('div', { class: 'title-wrap' },
        h('div', { class: 'logo' }, 'BIOME'),
        h('p', { class: 'tagline' }, 'Design a species. Release it into a living sea. There is no best build, only the best build for this world.'),
        h('div', { class: 'stack' },
          btn('Dive in', () => show('modes'), 'primary big'),
          h('p', { class: 'center tiny faint', style: { marginTop: '18px' } }, `v${VERSION} · works offline · no ads, no streaks`))));
    return el;
  },

  // ---------------- mode select ----------------
  modes() {
    if (!loop.ambient) startAmbient();
    const prog = cleared().length;
    return h('div', { class: 'screen scrim' },
      topbar('Biome', () => show('title')),
      h('div', { class: 'stack', style: { marginTop: '8px' } },
        btn('Campaign', () => show('campaign'), 'big', `${prog}/${BIOMES.length} biomes cleared · from the sunlit shallows to the trench`),
        btn('Ranked arenas', () => show('arenas'), 'big', 'Three-minute runs against fixed ghost ecosystems. Local top 10' + (net.online() ? ' + global' : '')),
        btn('Sandbox', () => show('sandbox'), 'big', 'Any build, any world, any opponents. No score.'),
        h('div', { class: 'grid2' },
          btn('My species', () => show('library'), '', `${S.library.length} saved`),
          btn('Field journal', () => show('journal'), '', `${S.journal.length}/${JOURNAL_ORDER.length} notes`)),
        btn('Settings', () => show('settings'), 'small ghost')));
  },

  // ---------------- campaign map ----------------
  campaign() {
    const list = h('div', { class: 'map' });
    let open = true;
    BIOMES.forEach((b, i) => {
      const st = S.campaign[b.id] || 0;
      const unlocked = open;
      if (!st) open = false;
      const u = b.unlock || {};
      const reward = [...(u.diets || []).map((d) => DIET_INFO[d].label), ...(u.traits || []).map((t) => TRAIT_INFO[t].label), ...(u.acts || []).map((a) => ACT_INFO[a].label), u.slots ? `${u.slots} rule slots` : null].filter(Boolean);
      list.append(h('div', { class: 'lvl' + (unlocked ? '' : ' locked') },
        h('button', { class: 'btn', style: { width: '100%' }, disabled: !unlocked, onclick: () => {
          newSession('campaign', { biome: b, bots: b.bots(), seed: 7000 + i * 101, unlocks: campaignUnlocks(), title: b.name, duration: RUN_TICKS });
          show('briefing');
        } },
          h('div', { class: 'row' }, h('b', { style: { flex: 1 } }, `${i + 1}. ${b.name}`), stars(st)),
          h('span', { class: 'sub' }, `${b.depthLabel} · ${b.pressure}`),
          reward.length ? h('span', { class: 'sub', style: { color: 'var(--accent2)' } }, 'Unlocks: ' + reward.join(', ')) : null)));
    });
    return h('div', { class: 'screen scrim' }, topbar('Campaign', () => show('modes')),
      h('p', { class: 'muted small' }, 'Each biome adds a new pressure. Earn ★ by surviving to the end; ★★ and ★★★ need a high score. A cleared biome unlocks new traits and rules.'),
      list);
  },

  // ---------------- briefing: read the world before you design ----------------
  briefing() {
    const s = session, b = s.biome;
    const residents = h('div');
    for (const bt of s.bots) residents.append(speciesCard(bt, bt.ghost ? h('span', { class: 'badge' }, 'ghost') : null, () => botSheet(bt)));
    store.markSeen(s.bots.map((x) => x.id));
    const lib = S.library;
    const el = h('div', { class: 'screen scrim' },
      topbar(s.title, () => show(s.mode === 'campaign' ? 'campaign' : s.mode === 'sandbox' ? 'sandbox' : 'arenas')),
      h('div', { class: 'panel' },
        h('div', { class: 'small muted' }, `${b.depthLabel}${s.mode === 'campaign' ? ` · ★★ ${b.stars[0]} · ★★★ ${b.stars[1]}` : ''}`),
        h('p', {}, b.pressure),
        h('div', { class: 'note small' }, '💡 ', b.hint)),
      h('h2', {}, 'Residents'),
      h('p', { class: 'small faint' }, 'Tap a resident to see its full build and rules.'),
      residents,
      h('h2', {}, 'Your species'),
      speciesCard(s.draft, null, () => show('designer')),
      h('div', { class: 'footer-actions' },
        lib.length ? h('button', { class: 'btn', onclick: () => pickFromLibrary() }, 'Load saved') : null,
        h('button', { class: 'btn primary', onclick: () => show('designer') }, 'Design →')));
    if (s.mode === 'campaign' && S.campaignBest[b.id]) el.querySelector('.panel').append(h('div', { class: 'small faint' }, `Your best: ${S.campaignBest[b.id]}`));
    return el;
  },

  // ---------------- designer: body + behaviour ----------------
  designer(params = {}) {
    const s = session, d = s.draft, u = s.unlocks;
    let tab = params.tab || 'body';
    const pv = h('canvas', { class: 'preview' });
    const preview = new Preview(pv);
    preview.set(d);
    preview.start();
    const body = h('div');
    const root = h('div', { class: 'screen scrim' });

    const render = () => {
      conformDraft();
      preview.set(d);
      body.replaceChildren(tab === 'body' ? bodyTab() : rulesTab());
      tabs.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c.dataset.t === tab));
    };

    const bodyTab = () => {
      const cost = traitCost(d.traits);
      const wrap = h('div');
      wrap.append(h('div', { class: 'row', style: { marginTop: '10px' } },
        h('input', { type: 'text', value: d.name, maxlength: 24, oninput: (e) => { d.name = e.target.value; }, onchange: () => { d.name = sanitizeSpecies(d).name; }, 'aria-label': 'Species name' })));
      wrap.append(h('div', { style: { margin: '10px 0' } }, h('input', { type: 'range', class: 'hue', min: 0, max: 359, value: d.hue, oninput: (e) => { d.hue = +e.target.value; preview.set(d); }, 'aria-label': 'Colour' })));
      // diet
      wrap.append(h('h2', {}, 'Diet'), h('div', { class: 'row wrap' }, ...DIETS.map((k) => h('span', { class: 'chip' + (d.diet === k ? ' on' : '') + (u.diets.includes(k) ? '' : ' locked'), onclick: () => { d.diet = k; render(); } }, (u.diets.includes(k) ? '' : '🔒 ') + DIET_INFO[k].label))),
        h('p', { class: 'small faint' }, DIET_INFO[d.diet].desc));
      // depth
      wrap.append(h('h2', {}, 'Home depth'), h('div', { class: 'row wrap' }, ...DEPTHS.map((k) => h('span', { class: 'chip' + (d.depth === k ? ' on' : ''), onclick: () => { d.depth = k; render(); } }, DEPTH_LABEL[k]))),
        h('p', { class: 'small faint' }, DEPTH_INFO[d.depth], ' Living far from your home depth costs 50% more upkeep.'));
      // traits
      const tp = h('div', { class: 'panel' });
      tp.append(h('div', { class: 'row' }, h('h3', { style: { flex: 1, margin: 0 } }, 'Traits'), h('span', { class: 'budget' + (cost > BUDGET ? ' over' : '') }, `${BUDGET - cost} pts left`)));
      for (const k of TRAITS) {
        const locked = !u.traits.includes(k);
        const pips = h('div', { class: 'pips' });
        for (let i = 0; i < TRAIT_MAX[k]; i++) pips.append(h('span', { class: 'pip' + (i < d.traits[k] ? ' on' : '') }));
        const canUp = !locked && d.traits[k] < TRAIT_MAX[k] && cost + TRAIT_COST[k] <= BUDGET;
        tp.append(h('div', { class: 'trait', style: locked ? { opacity: 0.35 } : null },
          h('div', {}, h('div', { class: 'name' }, (locked ? '🔒 ' : '') + TRAIT_INFO[k].label + (TRAIT_COST[k] > 1 ? ` (${TRAIT_COST[k]} pts each)` : '')), pips),
          h('div', { class: 'stepper' },
            h('button', { disabled: locked || d.traits[k] === 0, onclick: () => { d.traits[k]--; render(); }, 'aria-label': 'decrease ' + k }, '−'),
            h('button', { disabled: !canUp, onclick: () => { d.traits[k]++; render(); }, 'aria-label': 'increase ' + k }, '+')),
          h('div', { class: 'desc' }, TRAIT_INFO[k].desc)));
      }
      wrap.append(h('h2', {}, 'Body'), tp);
      // mutation
      wrap.append(h('h2', {}, 'Mutation'), h('div', { class: 'row wrap' }, ...['None', 'Low', 'Medium', 'High'].map((l, i) => h('span', { class: 'chip' + (d.mutation === i ? ' on' : ''), onclick: () => { d.mutation = i; render(); } }, l))),
        h('p', { class: 'small faint' }, 'Offspring may shift one trait point at random. Low keeps your design; high adapts but drifts.'));
      // derived stats
      const st = statsFor(d);
      wrap.append(h('h2', {}, 'What that means'), h('div', { class: 'stat-grid' }, ...st.rows.map(([k, v]) => h('div', { class: 'stat' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v)))));
      // world read
      if (s.bots?.length) {
        const wr = worldRead(d, s.bots, s.biome);
        const p = h('div', { class: 'panel', style: { marginTop: '10px' } }, h('h3', {}, 'In this world'));
        p.append(h('p', { class: 'small' }, h('b', { class: 'threat' }, 'Can eat you: '), wr.threats.length ? wr.threats.map((x) => x.b.name + (x.faster ? ' (faster than you)' : '')).join(', ') : 'nothing here'));
        if (d.diet === 'hunter') p.append(h('p', { class: 'small' }, h('b', { class: 'preyc' }, 'You can eat: '), wr.prey.length ? wr.prey.map((x) => x.b.name + (x.faster ? ' (outruns you)' : '')).join(', ') : 'nothing'));
        p.append(h('p', { class: 'small' }, h('b', { style: { color: 'var(--warn)' } }, 'Competes with you: '), wr.rivals.length ? wr.rivals.map((x) => x.b.name).join(', ') : 'nobody, an open niche?'));
        for (const w of wr.warnings) p.append(h('p', { class: 'small', style: { color: 'var(--bad)' } }, '⚠ ' + w));
        wrap.append(p);
      }
      return wrap;
    };

    const rulesTab = () => {
      const wrap = h('div');
      wrap.append(h('p', { class: 'small muted', style: { marginTop: '10px' } }, `Rules are checked top to bottom every moment. The first rule whose condition is true AND whose action is possible wins. ${u.slots} slots unlocked.`));
      d.rules.forEach((r, i) => {
        wrap.append(h('div', { class: 'rule' },
          h('span', { class: 'n' }, i + 1),
          h('span', { class: 'kw' }, 'IF'),
          h('span', { class: 'pick cond', onclick: () => pickSheet('Condition', u.conds, COND_INFO, r.c, (v) => { r.c = v; render(); }) }, COND_INFO[r.c]?.label || r.c),
          h('span', { class: 'kw' }, '→'),
          h('span', { class: 'pick act', onclick: () => pickSheet('Action', u.acts, ACT_INFO, r.a, (v) => { r.a = v; render(); }) }, ACT_INFO[r.a]?.label || r.a),
          h('div', { class: 'ctl' },
            h('button', { onclick: () => { if (i > 0) { [d.rules[i - 1], d.rules[i]] = [d.rules[i], d.rules[i - 1]]; render(); } }, 'aria-label': 'move up' }, '▲'),
            h('button', { onclick: () => { d.rules.splice(i, 1); render(); }, 'aria-label': 'delete rule' }, '✕'))));
      });
      if (d.rules.length < u.slots) wrap.append(h('button', { class: 'btn', style: { width: '100%', textAlign: 'center' }, onclick: () => { d.rules.push({ c: u.conds.includes('hungry') ? 'hungry' : u.conds[0], a: 'feed' }); render(); } }, '+ Add rule'));
      wrap.append(h('div', { class: 'rule fallback' }, h('span', { class: 'n' }, '∞'), h('span', { class: 'kw' }, 'OTHERWISE'), h('span', { class: 'pick act' }, 'Feed (and breed when well fed)')));
      wrap.append(h('div', { class: 'note small' }, 'Tips: hunters with "full → rest" leave prey alive to breed. Prey with "predator near → flee" at the top never stop to eat when hunters are everywhere. "Breed early" trades the health of the young for numbers.'));
      return wrap;
    };

    const tabs = h('div', { class: 'tabs' },
      h('span', { class: 'chip', 'data-t': 'body', onclick: () => { tab = 'body'; render(); } }, 'Body'),
      h('span', { class: 'chip', 'data-t': 'rules', onclick: () => { tab = 'rules'; render(); } }, 'Behaviour'),
      h('span', { class: 'spacer' }),
      h('span', { class: 'chip', onclick: () => shareSheet(sanitizeSpecies(d)) }, 'Share'),
      h('span', { class: 'chip', onclick: () => { const saved = store.upsertSpecies(d); d.id = saved.id; toast(toasts, 'Saved to My species'); } }, 'Save'));
    const toasts = h('div', { class: 'toasts' });
    root.append(topbar('Design', () => show(s.mode === 'sandbox' ? 'sandboxSetup' : 'briefing')), pv, tabs, body,
      h('div', { class: 'footer-actions' }, h('button', { class: 'btn primary', onclick: () => {
        const saved = store.upsertSpecies(d); d.id = saved.id;
        if (s.mode === 'sandbox') { session.afterDesign = true; show('sandboxSetup'); } else show('run');
      } }, s.mode === 'sandbox' ? 'Done' : 'Release into the world →')), toasts);
    render();
    return { el: root, cleanup: () => preview.stop() };
  },

  // ---------------- the simulation run ----------------
  run() {
    const s = session;
    const player = { ...sanitizeSpecies(s.draft), count: s.draft.count };
    const pM = 2 + player.traits.size * 2;
    const baseCount = { filter: 40, grazer: 28, hunter: 8, scavenger: 14 }[player.diet];
    player.count = Math.max(4, Math.round((baseCount * 6) / (pM + 4)));
    const species = s.mode === 'sandbox' ? s.species.map((x) => ({ ...x })) : [player, ...s.bots];
    const playerIdx = s.mode === 'sandbox' ? -1 : 0;
    const duration = s.mode === 'sandbox' ? 20 * 60 * 30 : s.duration || RUN_TICKS;
    const sim = new Sim({ biome: s.biome, species, seed: s.seed, duration });
    const hues = species.map((x) => x.hue);
    // Keep the player's colour unmistakable: rotate any resident that sits too close to it.
    if (playerIdx >= 0) {
      const dist = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };
      for (let i = 0; i < hues.length; i++) {
        if (i === playerIdx) continue;
        let tries = 0;
        while (dist(hues[i], hues[playerIdx]) < 30 && tries++ < 12) hues[i] = (hues[i] + 37) % 360;
      }
    }
    loop.ambient = false;
    runSim(sim, hues, playerIdx);
    R.resetCam();
    loop.speed = 1;
    loop.paused = false;
    const snaps = [sim.snapshot()];
    let lastEv = 0, seenEv = new Set();
    const toasts = h('div', { class: 'toasts' });
    const timeEl = h('div', { class: 'time' });
    const prog = h('i', { class: 'prog' });
    const legend = h('div', { class: 'legend' });
    const spark = h('canvas', { class: 'spark' });
    const insp = h('div', { class: 'inspector' });
    let selected = null, highlight = null, finished = false;

    const speeds = s.mode === 'sandbox' ? [1, 2, 4, 8, 16] : [1, 2, 4, 8];
    const speedBtns = speeds.map((v) => h('button', { class: 'btn small speedbtn' + (v === 1 ? ' on' : ''), onclick: () => setSpeed(v) }, v + '×'));
    const pauseBtn = h('button', { class: 'btn small icon', onclick: () => { loop.paused = !loop.paused; pauseBtn.textContent = loop.paused ? '▶' : '❚❚'; }, 'aria-label': 'Pause' }, '❚❚');
    function setSpeed(v) { loop.speed = v; speedBtns.forEach((b, i) => b.classList.toggle('on', speeds[i] === v)); if (loop.paused) pauseBtn.click(); }

    const legendChips = species.map((sp, i) => {
      const c = h('span', { class: 'chip', onclick: () => { highlight = highlight === i ? null : i; legendChips.forEach((x, j) => x.classList.toggle('on', j === highlight)); } },
        h('span', { class: 'dot', style: { color: `hsl(${hues[i]},90%,60%)`, background: `hsl(${hues[i]},90%,60%)` } }), h('span', {}, (i === playerIdx ? '★ ' : '') + sp.name), h('b', { class: 'n' }, '0'));
      legend.append(c);
      return c;
    });

    const skipBtn = s.mode !== 'sandbox' ? h('button', { class: 'btn small icon', onclick: () => fastFinish(), 'aria-label': 'Skip to end' }, '⏭') : null;
    const hud = h('div', { class: 'screen passthru', style: { padding: 0 } },
      h('div', { class: 'hud-top' },
        h('button', { class: 'btn small icon ghost', onclick: () => confirmSheet(ui, 'Leave this run?', 'The run will be lost.', 'Leave', () => { show(s.mode === 'sandbox' ? 'sandboxSetup' : 'briefing'); }), 'aria-label': 'Exit' }, '✕'),
        h('div', { style: { flex: 1 } }, timeEl, h('div', { class: 'bname' }, s.biome.name)),
        pauseBtn, h('div', { class: 'seg' }, ...speedBtns), skipBtn, prog),
      toasts,
      insp,
      h('div', { class: 'hud-bot' }, legend, spark));

    const updateHud = () => {
      timeEl.textContent = fmtTime(sim.tick); if (s.mode !== 'sandbox') prog.style.width = Math.min(100, (100 * sim.tick) / duration) + '%';
      species.forEach((sp, i) => {
        const n = sim.species[i].pop;
        legendChips[i].querySelector('.n').textContent = n;
        legendChips[i].classList.toggle('dead', n === 0);
      });
      drawGraph(spark, sim.history, species, hues, { compact: true, player: playerIdx, duration: Math.max(duration === 20 * 60 * 30 ? sim.tick + 1 : duration, 1), highlight });
      if (selected) renderInspector();
    };

    const renderInspector = () => {
      if (!selected || selected.dead) {
        insp.replaceChildren(selected ? h('div', { class: 'panel small' }, `This ${species[selected.sp].name} ${DEATH_NAMES[selected.dead] ? 'died: ' + DEATH_NAMES[selected.dead] : 'is gone'}.`, ' ', h('button', { class: 'btn small ghost', onclick: () => { selected = null; R.selected = null; loop.follow = null; insp.replaceChildren(); } }, 'OK')) : '');
        return;
      }
      const c = selected, sp = species[c.sp], g = c.g;
      const rule = c.rule >= 0 ? sp.rules[c.rule] : null;
      const act = ACT_NAMES[c.act];
      insp.replaceChildren(h('div', { class: 'panel' },
        h('div', { class: 'row' }, h('span', { class: 'dot', style: { color: `hsl(${hues[c.sp]},90%,60%)`, background: `hsl(${hues[c.sp]},90%,60%)` } }), h('b', { style: { flex: 1 } }, sp.name + (c.gen ? ` · gen ${c.gen}` : '')),
          h('button', { class: 'btn small' + (loop.follow === c ? ' primary' : ''), onclick: () => { loop.follow = loop.follow === c ? null : c; if (loop.follow) { R.cam.zoom = Math.max(R.cam.zoom, 2.2); } renderInspector(); } }, loop.follow === c ? 'Following' : 'Follow'),
          h('button', { class: 'btn small icon ghost', onclick: () => { selected = null; R.selected = null; loop.follow = null; insp.replaceChildren(); } }, '✕')),
        h('div', { class: 'small', style: { margin: '6px 0' } }, h('span', { class: 'muted' }, 'Doing: '), h('b', {}, ACT_INFO[act]?.label || act), h('span', { class: 'faint' }, rule ? `  ← rule ${c.rule + 1}: IF ${COND_INFO[rule.c]?.label} → ${ACT_INFO[rule.a]?.label}` : '  ← default behaviour')),
        h('div', { class: 'row small' }, h('span', { class: 'muted', style: { width: '56px' } }, 'Energy'), h('div', { class: 'ebar', style: { flex: 1 } }, h('i', { style: { width: Math.max(0, Math.min(100, (c.e * 100) / g.maxE)) + '%' } })), h('span', { class: 'faint' }, Math.round((c.e * 100) / g.maxE) + '%')),
        h('div', { class: 'row small', style: { marginTop: '4px' } }, h('span', { class: 'muted', style: { width: '56px' } }, 'Age'), h('div', { class: 'ebar', style: { flex: 1 } }, h('i', { style: { width: Math.min(100, (c.age * 100) / g.maxAge) + '%', background: 'linear-gradient(90deg,#5ff7ff,#b58cff)' } })), h('span', { class: 'faint' }, Math.round(c.age / TPS) + 's')),
        h('div', { class: 'mini-bars' }, ...TRAITS.filter((k) => g[k] > 0).map((k) => h('span', {}, TRAIT_INFO[k].label + ' ', h('b', {}, g[k]))), c.hidden ? h('span', {}, h('b', {}, 'hidden')) : null, c.strand ? h('span', { class: 'threat' }, 'out of water') : null)));
    };

    const onTap = (e) => {
      const c = R.pick(e.detail.x, e.detail.y);
      selected = c; R.selected = c;
      if (!c) { loop.follow = null; insp.replaceChildren(); return; }
      renderInspector();
    };
    canvas.addEventListener('worldtap', onTap);

    let hudTimer = setInterval(updateHud, 250);
    loop.onTick = (sim) => {
      if (sim.tick % 100 === 0) snaps.push(sim.snapshot());
      if (sim.tick - lastEv >= TPS && playerIdx >= -1) {
        lastEv = sim.tick;
        for (const ev of events(sim)) {
          const key = ev.t + ':' + ev.sp + ':' + ev.kind;
          if (seenEv.has(key)) continue;
          seenEv.add(key);
          if (sim.tick - ev.t > TPS * 3) continue;
          toast(toasts, ev.text, ev.sp === playerIdx, fmtTime(ev.t));
        }
      }
      if (sim.done() && !finished) { finished = true; setTimeout(finish, 50); }
    };

    function fastFinish() {
      const msg = h('div', { class: 'overlay-msg' }, h('div', { class: 'panel center' }, h('h3', {}, 'Fast-forwarding…'), h('div', { class: 'bar', style: { width: '220px', marginTop: '8px' } }, h('i', { style: { width: '0%' } }))));
      hud.append(msg);
      loop.paused = true;
      const barI = msg.querySelector('.bar > i');
      const chunk = () => {
        const end = performance.now() + 24;
        while (!sim.done() && performance.now() < end) { sim.step(); loop.onTick(sim); }
        barI.style.width = Math.round((sim.tick * 100) / duration) + '%';
        if (!sim.done()) requestAnimationFrame(chunk); else msg.remove();
      };
      chunk();
    }

    function finish() {
      if (s.mode === 'sandbox') return;
      if (sim.tick % TPS !== 0) sim.record();
      snaps.push(sim.snapshot());
      loop.paused = true;
      const sc = score(sim, 0);
      session.last = { sim, snaps, species, hues, playerIdx, duration, score: sc };
      hud.append(h('div', { class: 'overlay-msg' }, h('div', { class: 'panel center', style: { minWidth: '260px' } },
        h('div', { class: 'tiny faint' }, 'RUN COMPLETE'),
        h('div', { class: 'score-big', style: { fontSize: '48px' } }, sc.total),
        h('p', { class: 'small muted' }, sim.species[0].pop > 0 ? `${sim.species[0].pop} of your ${species[0].name} survive.` : `Your ${species[0].name} went extinct at ${fmtTime(sim.species[0].extinctAt)}.`),
        h('button', { class: 'btn primary', style: { width: '100%' }, onclick: () => show('results') }, 'See what happened'))));
    }

    if (s.mode === 'sandbox') hud.append(sandboxTools(sim, species, hues, legend, legendChips));

    return { el: hud, cleanup: () => { clearInterval(hudTimer); canvas.removeEventListener('worldtap', onTap); loop.onTick = null; loop.follow = null; R.selected = null; } };
  },

  // ---------------- results ----------------
  results() {
    const s = session, L = s.last, sim = L.sim, sc = L.score;
    const rep = speciesReport(sim, 0);
    const evs = events(sim);
    const alive = sim.species[0].pop > 0;
    let header = null;
    if (s.mode === 'campaign') {
      const b = s.biome;
      const st = alive ? 1 + (sc.total >= b.stars[0] ? 1 : 0) + (sc.total >= b.stars[1] ? 1 : 0) : 0;
      const before = S.campaign[b.id] || 0;
      if (!L.recorded) { store.recordCampaign(b.id, st, sc.total); L.recorded = true; L.stars = st; L.newlyCleared = before === 0 && st > 0; }
      header = h('div', { class: 'center' }, stars(L.stars), h('p', { class: 'small muted' }, L.stars ? (L.newlyCleared ? 'Biome cleared! New tools unlocked.' : `★★ at ${b.stars[0]} · ★★★ at ${b.stars[1]}`) : 'Your species did not survive to the end. Survive to earn a star.'));
      if (L.newlyCleared) {
        const u = b.unlock || {};
        const items = [...(u.diets || []).map((d) => 'Diet: ' + DIET_INFO[d].label), ...(u.traits || []).map((t) => 'Trait: ' + TRAIT_INFO[t].label), ...(u.conds || []).map((c) => 'Condition: ' + COND_INFO[c].label), ...(u.acts || []).map((a) => 'Action: ' + ACT_INFO[a].label), u.slots ? `${u.slots} rule slots` : null].filter(Boolean);
        if (items.length) header.append(h('div', { class: 'note small', style: { textAlign: 'left' } }, h('b', {}, 'Unlocked: '), items.join(' · ')));
      }
    } else if (s.mode === 'ranked' || s.mode === 'weekly') {
      if (!L.recorded) {
        const code = encodeSpecies(sanitizeSpecies(s.draft), CONDITIONS, ACTIONS);
        const entry = { score: sc.total, name: s.draft.name, player: S.settings.playerName || 'You', code };
        L.rank = store.recordArena(s.arena, entry);
        L.recorded = true;
        if (net.online() && s.mode === 'weekly') net.submitSpecies(s.arena.slice(7), code, s.draft.name); // join next visitors' world
        if (net.online()) net.submitScore(s.arena, { ...entry, seed: s.seed }).then((r) => { if (r && rankEl) rankEl.textContent += ` · global #${r.rank ?? '?'}`; });
      }
      var rankEl = h('p', { class: 'small muted center' }, L.rank ? `Local rank #${L.rank} in ${s.title}` : `Not in your local top 10 for ${s.title}`);
      header = rankEl;
    }
    const fresh = L.fresh ?? (L.fresh = store.addJournal(insights(sim, 0).concat(fearInsight(sim, s.draft))));

    const graph = h('canvas', { class: 'graph' });
    const deaths = rep.deaths;
    const dTotal = deaths.reduce((a, b) => a + b, 0) || 1;
    const deathRows = [['Starved', deaths[1]], ['Eaten', deaths[2]], ['Old age', deaths[3]], ['Stranded', deaths[4]], ['Boiled', deaths[5]]].filter((x) => x[1] > 0);
    const foodTotal = rep.food.pl + rep.food.pa + rep.food.co + rep.food.pr || 1;
    const foodRows = [['Plankton', rep.food.pl], ['Patches', rep.food.pa], ['Carcasses', rep.food.co], ['Prey', rep.food.pr]].filter((x) => x[1] > 0);
    const myEvents = evs.filter((e) => e.sp === 0 && e.kind !== 'boom');
    const verdict = myEvents.length ? myEvents[myEvents.length - 1].text : alive ? trajectory(rep, sim.species[0].def.count || sim.history[0]?.sp[0]?.n || rep.final) : '';

    const el = h('div', { class: 'screen scrim' },
      topbar('Results', null),
      h('div', { class: 'score-big' }, sc.total), header,
      verdict ? h('div', { class: 'panel', style: { marginTop: '10px' } }, h('div', { class: 'tiny faint' }, 'WHAT DECIDED IT'), h('p', {}, verdict)) : null,
      h('div', { class: 'panel', style: { marginTop: '10px' } },
        ...[['Survival', sc.parts.survival, 250], ['Biomass', sc.parts.biomass, 400], ['Food web', sc.parts.web, 200], ['Balance', sc.parts.balance, 150]].map(([k, v, m]) =>
          h('div', { class: 'kv' }, h('span', { class: 'muted' }, k), h('div', { class: 'bar' }, h('i', { style: { width: (v * 100) / m + '%' } })), h('span', { class: 'num' }, v))),
        h('p', { class: 'tiny faint' }, `Biomass share ${(sc.share * 100).toFixed(0)}% · ${sc.deps.length} species fed on you · balance = other species still alive`)),
      h('h2', {}, 'Population'), graph,
      h('div', { class: 'legend', style: { marginTop: '6px', flexWrap: 'wrap' } }, ...L.species.map((sp, i) => h('span', { class: 'chip' }, h('span', { class: 'dot', style: { color: `hsl(${L.hues[i]},90%,60%)`, background: `hsl(${L.hues[i]},90%,60%)` } }), (i === 0 ? '★ ' : '') + sp.name, h('b', { class: 'faint' }, sim.species[i].pop)))),
      h('h2', {}, 'Why'),
      h('div', { class: 'grid2' },
        h('div', { class: 'panel small' }, h('div', { class: 'tiny faint' }, 'HOW YOURS DIED'), ...(deathRows.length ? deathRows.map(([k, v]) => h('div', { class: 'kv', style: { gridTemplateColumns: '64px 1fr 30px' } }, h('span', {}, k), h('div', { class: 'bar' }, h('i', { style: { width: (v * 100) / dTotal + '%', background: 'var(--bad)' } })), h('span', { class: 'num' }, v))) : [h('p', { class: 'faint' }, 'None died.')]),
          rep.eatenBy.length ? h('p', { class: 'faint' }, 'Eaten by ' + rep.eatenBy.map((x) => `${L.species[x.j].name} (${x.v})`).join(', ')) : null),
        h('div', { class: 'panel small' }, h('div', { class: 'tiny faint' }, 'WHAT YOU ATE'), ...(foodRows.length ? foodRows.map(([k, v]) => h('div', { class: 'kv', style: { gridTemplateColumns: '64px 1fr 30px' } }, h('span', {}, k), h('div', { class: 'bar' }, h('i', { style: { width: (v * 100) / foodTotal + '%', background: 'var(--good)' } })), h('span', { class: 'num' }, Math.round((v * 100) / foodTotal) + '%'))) : [h('p', { class: 'faint' }, 'Nothing.')]),
          rep.preyOf.length ? h('p', { class: 'faint' }, 'Fed on ' + rep.preyOf.map((x) => L.species[x.j].name).join(', ')) : null,
          sc.deps.length ? h('p', { class: 'preyc' }, 'Fed ' + sc.deps.map((x) => `${L.species[x.idx].name} (${Math.round(x.share * 100)}%)`).join(', ')) : null)),
      fresh.length ? h('div', { class: 'panel', style: { marginTop: '10px', borderColor: 'var(--accent2)' } }, h('div', { class: 'tiny', style: { color: 'var(--accent2)' } }, 'NEW FIELD NOTE'), ...fresh.map((id) => h('div', {}, h('h3', { style: { marginTop: '6px' } }, JOURNAL[id].title), h('p', { class: 'small muted' }, JOURNAL[id].text)))) : null,
      h('h2', {}, 'Event log'),
      h('div', { class: 'log panel' }, ...(evs.length ? evs.map((e) => h('div', { class: 'e' + (e.sp === 0 ? ' mine' : '') }, h('span', { class: 't' }, fmtTime(e.t)), h('span', {}, e.text))) : [h('p', { class: 'faint' }, 'A quiet run. No booms, crashes or extinctions.')])),
      h('div', { class: 'footer-actions' },
        h('button', { class: 'btn', onclick: () => show('replay') }, 'Replay'),
        h('button', { class: 'btn', onclick: () => show('designer') }, 'Tweak'),
        h('button', { class: 'btn primary', onclick: () => show(s.mode === 'campaign' ? 'campaign' : s.mode === 'weekly' || s.mode === 'ranked' ? 'arenas' : 'modes') }, 'Continue')));
    requestAnimationFrame(() => drawGraph(graph, sim.history, L.species, L.hues, { player: 0, duration: L.duration, events: evs }));
    return el;
  },

  // ---------------- replay with scrubbing ----------------
  replay() {
    const s = session, L = s.last;
    const sim = new Sim({ biome: s.biome, species: L.species, seed: s.seed, duration: L.duration });
    sim.restore(L.snaps[0]);
    runSim(sim, L.hues, 0);
    R.resetCam();
    loop.paused = false;
    loop.speed = 2;
    loop.onTick = () => { if (!dragging) { slider.value = sim.tick; drawG(); timeEl.textContent = fmtTime(sim.tick); } };
    let dragging = false;
    const timeEl = h('div', { class: 'time' }, '0:00');
    const graph = h('canvas', { class: 'spark', style: { height: '70px' } });
    const drawG = () => drawGraph(graph, L.sim.history, L.species, L.hues, { compact: true, player: 0, duration: L.duration, playhead: sim.tick });
    const seek = (t) => {
      let snap = L.snaps[0];
      for (const sn of L.snaps) if (sn.tick <= t) snap = sn;
      sim.restore(snap);
      while (sim.tick < t && !sim.done()) sim.step();
      R.selected = null;
      drawG();
      timeEl.textContent = fmtTime(sim.tick);
    };
    const slider = h('input', { type: 'range', min: 0, max: L.duration, value: 0, step: 20,
      oninput: (e) => { dragging = true; timeEl.textContent = fmtTime(+e.target.value); },
      onchange: (e) => { dragging = false; seek(+e.target.value); } });
    const pauseBtn = h('button', { class: 'btn small icon', onclick: () => { loop.paused = !loop.paused; pauseBtn.textContent = loop.paused ? '▶' : '❚❚'; } }, '❚❚');
    const speedBtns = [1, 2, 4, 8].map((v) => h('button', { class: 'btn small speedbtn' + (v === 2 ? ' on' : ''), onclick: () => { loop.speed = v; speedBtns.forEach((b) => b.classList.toggle('on', b.textContent === v + '×')); } }, v + '×'));
    const insp = h('div', { class: 'inspector' });
    const onTap = (e) => {
      const c = R.pick(e.detail.x, e.detail.y);
      R.selected = c;
      if (!c) { insp.replaceChildren(); return; }
      const sp = L.species[c.sp];
      const rule = c.rule >= 0 ? sp.rules[c.rule] : null;
      insp.replaceChildren(h('div', { class: 'panel small' }, h('b', {}, sp.name), ` · ${ACT_INFO[ACT_NAMES[c.act]]?.label} `, h('span', { class: 'faint' }, rule ? `(rule ${c.rule + 1}: ${COND_INFO[rule.c]?.label} → ${ACT_INFO[rule.a]?.label})` : '(default)'), ` · energy ${Math.round((c.e * 100) / c.g.maxE)}%`));
    };
    canvas.addEventListener('worldtap', onTap);
    requestAnimationFrame(drawG);
    const el = h('div', { class: 'screen passthru', style: { padding: 0 } },
      h('div', { class: 'hud-top' }, h('button', { class: 'btn small icon ghost', onclick: () => show('results') }, '‹'), h('div', { style: { flex: 1 } }, timeEl, h('div', { class: 'bname' }, 'Replay · ' + s.biome.name)), pauseBtn, h('div', { class: 'seg' }, ...speedBtns)),
      insp,
      h('div', { class: 'hud-bot' }, graph, h('div', { class: 'scrub', style: { marginTop: '6px' } }, slider)));
    return { el, cleanup: () => { canvas.removeEventListener('worldtap', onTap); loop.onTick = null; R.selected = null; } };
  },

  // ---------------- ranked arenas + leaderboards ----------------
  arenas() {
    const wk = isoWeek();
    const list = h('div', { class: 'stack' });
    list.append(btn(`Weekly world · ${wk}`, () => startWeekly(wk), 'big', net.online() ? 'A shared world: everyone’s submitted species plus this week’s seed.' : 'This week’s generated world, the same for everyone. Set a server URL in Settings to share it.'));
    for (const a of ARENAS) {
      const best = (S.arenas[a.id] || [])[0];
      const b = biomeById(a.biome);
      list.append(btn(a.name, () => {
        const ghosts = GHOSTS[a.id] ? [{ ...GHOSTS[a.id], ghost: true }] : [];
        newSession('ranked', { biome: b, arena: a.id, bots: [...a.bots(), ...ghosts], seed: a.seed, unlocks: FULL_UNLOCKS, title: a.name, duration: RUN_TICKS });
        show('briefing');
      }, 'big', `${b.name} · ${best ? 'best ' + best.score : 'no score yet'}`));
    }
    return h('div', { class: 'screen scrim' }, topbar('Ranked', () => show('modes'), h('button', { class: 'btn small', onclick: () => show('leaderboard') }, 'Leaderboards')),
      h('p', { class: 'small muted' }, 'Every arena is a fixed seed and a fixed ghost ecosystem, so the same build always gets the same score. The only variable is your design.'),
      list);
  },

  leaderboard(params = {}) {
    let arena = params.arena || ARENAS[0].id;
    const body = h('div');
    const tabs = h('div', { class: 'row wrap', style: { marginBottom: '10px' } });
    const all = [...ARENAS.map((a) => [a.id, a.name]), ['weekly-' + isoWeek(), 'Weekly']];
    const render = () => {
      tabs.replaceChildren(...all.map(([id, name]) => h('span', { class: 'chip' + (id === arena ? ' on' : ''), onclick: () => { arena = id; render(); } }, name)));
      const local = S.arenas[arena] || [];
      body.replaceChildren(h('h2', {}, 'Your top 10'),
        local.length ? h('div', { class: 'log panel' }, ...local.map((e, i) => h('div', { class: 'e' }, h('span', { class: 't' }, '#' + (i + 1)), h('span', { style: { flex: 1 } }, e.name, h('span', { class: 'faint' }, ' · ' + e.date)), h('b', {}, e.score), h('button', { class: 'btn small ghost', onclick: () => { const sp = decodeSpecies(e.code, CONDITIONS, ACTIONS); if (sp) shareSheet(sp); } }, 'Code')))) : h('div', { class: 'empty' }, 'No runs yet.'));
      if (net.online()) {
        const g = h('div', { class: 'empty' }, 'Loading global board…');
        body.append(h('h2', {}, 'Global'), g);
        net.getLeaderboard(arena).then((r) => {
          if (!r || !r.entries) { g.textContent = 'Could not reach the server.'; return; }
          g.replaceWith(h('div', { class: 'log panel' }, ...r.entries.map((e, i) => h('div', { class: 'e' }, h('span', { class: 't' }, '#' + (i + 1)), h('span', { style: { flex: 1 } }, String(e.name).slice(0, 24), h('span', { class: 'faint' }, ' · ' + String(e.player || '').slice(0, 20))), h('b', {}, e.score)))));
        });
      }
    };
    render();
    return h('div', { class: 'screen scrim' }, topbar('Leaderboards', () => show('arenas')), tabs, body);
  },

  // ---------------- sandbox ----------------
  sandbox() {
    const list = h('div', { class: 'stack' });
    for (const b of BIOMES) list.append(btn(b.name, () => {
      session = { mode: 'sandbox', biome: b, bots: b.bots(), species: b.bots(), seed: (Math.random() * 1e9) | 0, unlocks: FULL_UNLOCKS, title: b.name, draft: clone(S.library[0] || { ...blankSpecies(), name: 'Firstlight' }) };
      show('sandboxSetup');
    }, '', b.pressure));
    return h('div', { class: 'screen scrim' }, topbar('Sandbox', () => show('modes')), h('p', { class: 'small muted' }, 'Pick a world. Then add, remove and resize any species, run at any speed, and spawn creatures by tapping.'), list);
  },

  sandboxSetup() {
    const s = session;
    const list = h('div');
    const render = () => {
      list.replaceChildren(...s.species.map((sp, i) => speciesCard(sp, h('div', { class: 'row' },
        h('button', { class: 'btn small icon', onclick: (e) => { e.stopPropagation(); sp.count = Math.max(1, Math.round((sp.count || 10) / 1.5)); render(); } }, '−'),
        h('button', { class: 'btn small icon', onclick: (e) => { e.stopPropagation(); sp.count = Math.min(120, Math.round((sp.count || 10) * 1.5) + 1); render(); } }, '+'),
        h('button', { class: 'btn small icon ghost', onclick: (e) => { e.stopPropagation(); s.species.splice(i, 1); render(); } }, '✕')))));
      if (!s.species.length) list.append(h('div', { class: 'empty' }, 'An empty sea. Add some species.'));
    };
    render();
    const addSheet = () => sheet(ui, 'Add a species', (sh, close) => {
      sh.append(h('h2', {}, 'Mine'));
      if (!S.library.length) sh.append(h('p', { class: 'faint small' }, 'No saved species yet.'));
      for (const sp of S.library) sh.append(speciesCard(sp, null, () => { s.species.push({ ...clone(sp), count: 20 }); close(); render(); }));
      sh.append(h('button', { class: 'btn', style: { width: '100%', marginTop: '8px', textAlign: 'center' }, onclick: () => { close(); session.draft = { ...blankSpecies(), name: 'Sandbox species' }; show('designer'); } }, '+ Design a new one'));
      sh.append(h('h2', {}, 'Residents of the sea'));
      for (const id of Object.keys(BOTS)) sh.append(speciesCard(BOTS[id], null, () => { s.species.push(bot(id)); close(); render(); }));
    });
    if (session.afterDesign && session.draft) { s.species.push({ ...clone(sanitizeSpecies(session.draft)), count: 20 }); session.afterDesign = false; render(); }
    return h('div', { class: 'screen scrim' }, topbar('Sandbox · ' + s.biome.name, () => show('sandbox')),
      list,
      h('div', { class: 'footer-actions' }, h('button', { class: 'btn', onclick: addSheet }, '+ Species'), h('button', { class: 'btn primary', disabled: !s.species.length, onclick: () => { s.seed = (Math.random() * 1e9) | 0; show('run'); } }, 'Run ▶')));
  },

  // ---------------- library ----------------
  library() {
    const list = h('div');
    const render = () => {
      list.replaceChildren(...(S.library.length ? S.library.map((sp) => speciesCard(sp, null, () => libSheet(sp, render))) : [h('div', { class: 'empty' }, 'Species you design are saved here automatically.')]));
    };
    render();
    return h('div', { class: 'screen scrim' }, topbar('My species', () => show('modes'), h('button', { class: 'btn small', onclick: () => importSheet(() => render()) }, 'Import')), list);
  },

  // ---------------- journal + bestiary ----------------
  journal() {
    let tab = 'notes';
    const body = h('div');
    const tabs = h('div', { class: 'tabs' });
    const render = () => {
      tabs.replaceChildren(h('span', { class: 'chip' + (tab === 'notes' ? ' on' : ''), onclick: () => { tab = 'notes'; render(); } }, 'Field notes'), h('span', { class: 'chip' + (tab === 'bestiary' ? ' on' : ''), onclick: () => { tab = 'bestiary'; render(); } }, 'Bestiary'));
      if (tab === 'notes') {
        body.replaceChildren(h('p', { class: 'small muted' }, 'Lessons the sea has taught you. Each one is unlocked by something that happened to one of your species.'),
          ...JOURNAL_ORDER.map((id) => S.journal.includes(id) ? h('div', { class: 'panel' }, h('h3', {}, JOURNAL[id].title), h('p', { class: 'small muted' }, JOURNAL[id].text)) : h('div', { class: 'panel', style: { opacity: 0.5 } }, h('h3', {}, '???'), h('p', { class: 'small faint' }, 'Hint: ' + JOURNAL[id].hint))));
      } else {
        body.replaceChildren(...Object.entries(BOTS).map(([id, b]) => S.seen.includes(id) ? speciesCard(b, null, () => botSheet({ ...b, id })) : h('div', { class: 'card', style: { opacity: 0.4 } }, h('div', { class: 'body' }, h('h3', {}, '???'), h('div', { class: 'small faint' }, 'Not yet encountered.')))));
      }
    };
    render();
    return h('div', { class: 'screen scrim' }, topbar('Field journal', () => show('modes')), tabs, body);
  },

  // ---------------- settings ----------------
  settings() {
    const st = S.settings;
    const set = (k, v) => { st[k] = v; store.save(); };
    const q = h('div', { class: 'row wrap' });
    const renderQ = () => q.replaceChildren(...['low', 'med', 'high'].map((k) => h('span', { class: 'chip' + (st.quality === k ? ' on' : ''), onclick: () => { set('quality', k); R.setQuality(k); renderQ(); } }, { low: 'Battery saver', med: 'Balanced', high: 'Stunning' }[k])));
    renderQ();
    const toggle = (k, label, sub, after) => { const c = h('span', { class: 'chip' + (st[k] ? ' on' : ''), onclick: () => { set(k, !st[k]); c.classList.toggle('on', st[k]); after?.(); } }, label); return h('div', {}, c, h('p', { class: 'small faint' }, sub)); };
    const url = h('input', { type: 'text', value: st.workerUrl, placeholder: 'https://biome.your-name.workers.dev', onchange: (e) => set('workerUrl', e.target.value.trim()) });
    const name = h('input', { type: 'text', value: st.playerName, maxlength: 20, placeholder: 'Shown on global leaderboards', onchange: (e) => set('playerName', e.target.value.replace(/[^\p{L}\p{N} _.-]/gu, '').slice(0, 20)) });
    return h('div', { class: 'screen scrim' }, topbar('Settings', () => show('modes')),
      h('h2', {}, 'Graphics'), q, h('p', { class: 'small faint' }, 'Battery saver renders at 1× resolution with fewer particles. Stunning uses full resolution and glow on every creature.'),
      toggle('markers', 'Mark my creatures', 'Small dots over your own species when zoomed out.'),
      toggle('reduceMotion', 'Reduce motion', 'Freezes drifting particles and ambient animation.'),
      h('h2', {}, 'Online (optional)'), h('p', { class: 'small faint' }, 'The game is fully playable offline. A Biome server adds a shared weekly world and global leaderboards.'),
      url, h('div', { style: { height: '8px' } }), name,
      h('h2', {}, 'Data'),
      h('button', { class: 'btn', style: { width: '100%' }, onclick: () => confirmSheet(ui, 'Reset all progress?', 'This deletes your campaign progress, scores, journal and saved species on this device.', 'Reset everything', () => { store.resetAll(); location.reload(); }) }, 'Reset progress'),
      h('p', { class: 'tiny faint center', style: { marginTop: '24px' } }, `Biome v${VERSION}. A deterministic ecosystem: the same seed and species give the same result on every device.`));
  },
};

// ---------------- sheets and flows ----------------
function pickSheet(title, allowed, info, current, onPick) {
  sheet(ui, title, (sh, close) => {
    for (const k of allowed) sh.append(h('div', { class: 'opt' + (k === current ? ' sel' : ''), onclick: () => { close(); onPick(k); } }, h('b', {}, info[k]?.label || k), h('div', { class: 'd' }, info[k]?.desc || '')));
  });
}

function botSheet(b) {
  sheet(ui, b.name, (sh) => {
    const st = statsFor(b);
    sh.append(speciesCard(b), b.lore ? h('p', { class: 'small muted' }, b.lore) : null,
      h('div', { class: 'stat-grid' }, ...st.rows.map(([k, v]) => h('div', { class: 'stat' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v)))),
      h('h2', {}, 'Rules'),
      ...(b.rules.length ? b.rules.map((r, i) => h('div', { class: 'rule' }, h('span', { class: 'n' }, i + 1), h('span', { class: 'kw' }, 'IF'), h('span', { class: 'pick cond' }, COND_INFO[r.c]?.label), h('span', { class: 'kw' }, '→'), h('span', { class: 'pick act' }, ACT_INFO[r.a]?.label))) : [h('p', { class: 'small faint' }, 'No rules. It just feeds.')]));
    if (session?.draft && session.mode !== 'sandbox') {
      const me = derive(session.draft.traits, session.draft.diet), g = derive(b.traits, b.diet);
      const notes = [];
      if (canEatStats(g, me)) notes.push(h('p', { class: 'small threat' }, `⚠ It can eat your current design${g.maxSpd > me.maxSpd ? ', and it is faster than you' : ''}.`));
      if (canEatStats(me, g)) notes.push(h('p', { class: 'small preyc' }, `Your current design can eat it${g.maxSpd > me.maxSpd ? ', but it outruns you' : ''}.`));
      if (notes.length) sh.append(h('h2', {}, 'Versus your design'), ...notes);
    }
  });
}

function pickFromLibrary() {
  sheet(ui, 'Load a saved species', (sh, close) => {
    for (const sp of S.library) sh.append(speciesCard(sp, null, () => { session.draft = clone(sp); conformDraft(); close(); show('briefing'); }));
  });
}

function libSheet(sp, after) {
  sheet(ui, sp.name, (sh, close) => {
    sh.append(speciesCard(sp),
      h('div', { class: 'stack', style: { marginTop: '10px' } },
        btn('Share code', () => { close(); shareSheet(sp); }),
        btn('Duplicate', () => { store.upsertSpecies({ ...clone(sp), id: null, name: (sp.name + ' II').slice(0, 24) }); close(); after(); }),
        btn('Delete', () => { close(); confirmSheet(ui, 'Delete ' + sp.name + '?', 'This cannot be undone.', 'Delete', () => { store.deleteSpecies(sp.id); after(); }); }, 'ghost')));
  });
}

/** One honest sentence about how the player's population moved over the run. */
function trajectory(rep, start) {
  const D = ['', 'starvation', 'predators', 'old age', 'stranding', 'vent heat'];
  let top = 0; for (let j = 1; j < 6; j++) if (rep.deaths[j] > rep.deaths[top]) top = j;
  const cause = top ? ` Most deaths: ${D[top]}.` : '';
  const { name, final, peak } = rep;
  if (peak >= start * 1.5 && final < peak * 0.5) return `Your ${name} boomed to ${peak}, then fell back to ${final}.${cause}`;
  if (final >= start * 1.3) return `Your ${name} grew from ${start} to ${final}.${cause}`;
  if (final <= start * 0.7) return `Your ${name} shrank from ${start} to ${final}.${cause}`;
  return `Your ${name} held steady: ${start} at the start, ${final} at the end.${cause}`;
}

function fearInsight(sim, draft) {
  const r0 = draft.rules?.[0];
  const ev = events(sim).filter((e) => e.sp === 0 && (e.kind === 'crash' || e.kind === 'extinct'));
  return r0 && r0.c === 'predator_near' && r0.a === 'flee' && ev.some((e) => e.cause === 'starve') ? ['fear'] : [];
}

async function startWeekly(wk) {
  const arena = 'weekly-' + wk;
  let world = net.online() ? await net.getWorld(wk) : null;
  const rng = new Rng(hashStr(wk));
  const ocean = BIOMES.filter((b) => !b.land);
  let biome, bots, seed;
  if (world && world.seed && Array.isArray(world.species)) {
    biome = biomeById(world.biome) || ocean[world.seed % ocean.length];
    seed = world.seed >>> 0;
    const ghosts = world.species.slice(0, 5).map((x) => decodeSpecies(x.code, CONDITIONS, ACTIONS)).filter(Boolean).map((sp) => ({ ...sp, name: ('Ghost · ' + sp.name).slice(0, 24), ghost: true, count: 14 }));
    bots = [...biome.bots(), ...ghosts];
  } else {
    biome = ocean[rng.int(ocean.length)];
    seed = rng.next();
    const pool = Object.keys(BOTS).filter((id) => !BOTS[id].traits.amphib);
    const extra = bot(pool[rng.int(pool.length)]);
    bots = [...biome.bots(), extra].filter((b, i, a) => a.findIndex((x) => x.id === b.id) === i);
  }
  newSession('weekly', { biome, arena, bots, seed, unlocks: FULL_UNLOCKS, title: `Weekly · ${wk}`, duration: RUN_TICKS });
  show('briefing');
}

let sandboxTap = null;
function sandboxTools(sim, species, hues, legend, chips) {
  let spawnIdx = -1;
  const panel = h('div', { style: { position: 'absolute', right: '10px', bottom: 'calc(120px + var(--safe-bot))', display: 'flex', flexDirection: 'column', gap: '6px' } });
  const spawnBtn = h('button', { class: 'btn small', onclick: () => {
    sheet(ui, 'Tap the water to spawn…', (sh, close) => {
      species.forEach((sp, i) => sh.append(h('div', { class: 'opt', onclick: () => { spawnIdx = i; close(); spawnBtn.textContent = '✚ ' + sp.name.slice(0, 10); spawnBtn.classList.add('primary'); } }, sp.name)));
      sh.append(h('div', { class: 'opt', onclick: () => { spawnIdx = -1; close(); spawnBtn.textContent = '✚ Spawn'; spawnBtn.classList.remove('primary'); } }, 'Stop spawning'));
    });
  } }, '✚ Spawn');
  const cullBtn = h('button', { class: 'btn small', onclick: () => {
    sheet(ui, 'Remove a species', (sh, close) => {
      species.forEach((sp, i) => sh.append(h('div', { class: 'opt', onclick: () => { for (const c of sim.creatures) if (c.sp === i) sim.kill(c, 1); close(); } }, `Remove all ${sp.name}`)));
    });
  } }, '✖ Remove');
  const graphBtn = h('button', { class: 'btn small', onclick: () => {
    sheet(ui, 'Population so far', (sh) => {
      const g = h('canvas', { class: 'graph' });
      sh.append(g, h('div', { class: 'log' }, ...events(sim).slice(-12).map((e) => h('div', { class: 'e' }, h('span', { class: 't' }, fmtTime(e.t)), h('span', {}, e.text)))));
      requestAnimationFrame(() => drawGraph(g, sim.history, species, hues, { duration: sim.tick + 1 }));
    });
  } }, '📈 Graph');
  panel.append(spawnBtn, cullBtn, graphBtn);
  if (sandboxTap) canvas.removeEventListener('worldtap', sandboxTap);
  sandboxTap = (e) => {
    if (spawnIdx < 0 || !current || current.name !== 'run') return;
    const [wx, wy] = R.screenToWorld(e.detail.x, e.detail.y);
    const sp = sim.species[spawnIdx];
    for (let i = 0; i < 3; i++) {
      const c = sim.spawn(sp, sp.base, { x: Math.round(wx * 16), y: Math.round(wy * 16), gen: -1 }, (sp.base.maxE * 6) / 10 | 0, sp.base.maturity);
      if (c) sp.pop++;
    }
  };
  canvas.addEventListener('worldtap', sandboxTap);
  return panel;
}

// ---------------- boot ----------------
requestAnimationFrame(frame);
if (/[?&]debug\b/.test(location.search)) window.__biome = { R, loop }; // test hook only
show('title');
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {});
window.addEventListener('error', (e) => console.error('[biome]', e.message));
