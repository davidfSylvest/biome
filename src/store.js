// Local persistence. Every access is wrapped: private mode / quota errors must never break the game.
import { sanitizeSpecies } from './sim/species.js';

const KEY = 'biome.v1';
const DEFAULT = {
  library: [], // saved species
  campaign: {}, // biomeId -> best stars (0-3)
  campaignBest: {}, // biomeId -> best score
  arenas: {}, // arenaId -> [{score, name, code, date}]
  journal: [], // insight ids discovered
  seen: [], // bot ids encountered
  settings: { quality: 'med', markers: true, reduceMotion: false, workerUrl: '', playerName: '' },
  runs: 0,
};

let state = null;

function safeParse(s) { try { return JSON.parse(s); } catch { return null; } }

export function load() {
  if (state) return state;
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch { /* storage blocked */ }
  const data = safeParse(raw) || {};
  state = { ...structuredClone(DEFAULT), ...data, settings: { ...DEFAULT.settings, ...(data.settings || {}) } };
  state.library = (state.library || []).map((s) => ({ ...sanitizeSpecies(s), id: s.id || uid() }));
  return state;
}

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; } catch { return false; }
}

export function uid() { return Math.random().toString(36).slice(2, 10); }

export function upsertSpecies(sp) {
  const s = load();
  const clean = { ...sanitizeSpecies(sp), id: sp.id || uid() };
  const i = s.library.findIndex((x) => x.id === clean.id);
  if (i >= 0) s.library[i] = clean; else s.library.unshift(clean);
  save();
  return clean;
}

export function deleteSpecies(id) {
  const s = load();
  s.library = s.library.filter((x) => x.id !== id);
  save();
}

export function recordCampaign(biomeId, stars, score) {
  const s = load();
  s.campaign[biomeId] = Math.max(s.campaign[biomeId] || 0, stars);
  s.campaignBest[biomeId] = Math.max(s.campaignBest[biomeId] || 0, score);
  save();
}

/** Insert into local top-10; returns the rank (1-based) or 0 if it did not place. */
export function recordArena(arenaId, entry) {
  const s = load();
  const list = (s.arenas[arenaId] ||= []);
  const e = { ...entry, date: new Date().toISOString().slice(0, 10) };
  list.push(e);
  list.sort((a, b) => b.score - a.score);
  list.length = Math.min(list.length, 10);
  save();
  return list.indexOf(e) + 1;
}

export function addJournal(ids) {
  const s = load();
  const fresh = ids.filter((id) => !s.journal.includes(id));
  if (fresh.length) { s.journal.push(...fresh); save(); }
  return fresh;
}

export function markSeen(botIds) {
  const s = load();
  let changed = false;
  for (const id of botIds) if (id && !s.seen.includes(id)) { s.seen.push(id); changed = true; }
  if (changed) save();
}

export function resetAll() {
  state = structuredClone(DEFAULT);
  save();
}
