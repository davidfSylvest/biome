// Optional online layer (Cloudflare Worker). The game never depends on it: every call
// resolves to null on any failure, and nothing is called unless a URL is configured.
import { load } from './store.js';

function base() {
  const u = (load().settings.workerUrl || '').trim().replace(/\/+$/, '');
  return /^https:\/\//.test(u) ? u : '';
}

export const online = () => !!base();

async function call(path, opts = {}) {
  const b = base();
  if (!b) return null;
  try {
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), 6000);
    const res = await fetch(b + path, { ...opts, signal: ctl.signal, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
    clearTimeout(to);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export const getWorld = (week) => call(`/world/${encodeURIComponent(week)}`);
export const submitSpecies = (week, code, name) => call('/species', { method: 'POST', body: JSON.stringify({ week, code, name }) });
export const submitScore = (arena, entry) => call('/score', { method: 'POST', body: JSON.stringify({ arena, ...entry }) });
export const getLeaderboard = (arena) => call(`/leaderboard/${encodeURIComponent(arena)}`);
