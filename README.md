# Biome

**Design a species. Release it into a living bioluminescent sea. See whether it survives.**

A mobile-first ecosystem game in plain HTML/JS/Canvas. No build step, no dependencies, works offline.

**Play:** https://davidfsylvest.github.io/biome/ (portrait phone; works on desktop too)

## What it is

You get 16 trait points (size, speed, armour, senses, breeding, lifespan, glow, lungs), a diet, a home depth and up to 6 *if → then* behaviour rules. Then you release 30-odd of your creatures into a world that already has residents, and a deterministic simulation plays out for three minutes. There is no best build, only the best build *for this world*. The results screen says **why** things happened: who ate you, what you starved of, which species boomed and crashed, and who came to depend on you.

- **Campaign:** 12 biomes, from sunlit shallows to the trench, including four land and shore worlds late on. Each one adds a pressure and unlocks new traits and rules. ★ for surviving; ★★ and ★★★ need a high score.
- **Ranked arenas:** 6 fixed-seed arenas with ghost rivals, plus a weekly generated world. Same design means same score, always. Local top 10, and global boards if a server is configured.
- **Sandbox:** any world, any roster, up to 16× speed, spawn and remove creatures by tapping.
- **Learning tools:** live population graph, event log with cause attribution, tap-to-inspect (shows which rule fired), full replay with scrubbing, and a field journal that fills in as you discover ecological patterns.
- **Share codes:** `BIO1-…` strings carry a whole design.

Design rules it keeps: no streaks, no daily rewards, no ads, runs are 2–4 minutes, and every outcome can be explained.

## Run locally

Any static server, because ES modules need http:

```
python3 -m http.server 8000   # then open http://localhost:8000
```

## Layout

```
src/sim/        deterministic simulation: integer maths, seeded mulberry32, no Math.random
src/data/       biomes, arenas, resident species, journal entries
src/render/     Canvas renderer, procedural creatures, hero preview
src/ui/         screens, HUD, graphs
worker/         optional Cloudflare Worker (shared weekly world + leaderboards)
tools/          headless harnesses: M0 report, balance, level solver
test/           node:test: determinism, replay, share codes, every world runs
docs/           M0 report
```

## Tools

- `node tools/m0.mjs`: the Milestone 0 depth experiment (see `docs/M0_REPORT.md`).
- `node tools/gamecheck.mjs`: runs every campaign level and arena exactly as the game builds them and prints who is alive.
- `node tools/solve.mjs all 20`: random-searches designs using only the tools unlocked at each campaign level, to prove every level can be survived.
- `node --test test/*.test.mjs`: the tests (CI runs them before every deploy).

## Deploy

Pushing to `main` runs the tests and then deploys to GitHub Pages (`.github/workflows/pages.yml`). The repo's Pages source must be set to *GitHub Actions*. The optional server is in `worker/README.md`.
