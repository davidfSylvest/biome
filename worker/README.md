# Biome Worker (optional)

Shared weekly world + global leaderboards. **The game works fully offline without this.** Deploy it only if you want players to share worlds and compare scores.

## Endpoints

| Method | Path | Body | Returns |
|---|---|---|---|
| `POST` | `/species` | `{ week: "2026-W51", code: "BIO1-…", name }` | `{ ok, size }`: adds the species to that week's shared pool |
| `GET` | `/world/:week` | | `{ week, seed, biome, species: [{ code, name }] }` |
| `POST` | `/score` | `{ arena, code, player, name, score }` | `{ ok, rank, score }` |
| `GET` | `/leaderboard/:arena` | | `{ arena, entries: [top 20] }` |

- **Validation:** every species code is decoded, budget-checked and re-encoded into canonical form. Names are stripped to letters, digits and basic punctuation. Bodies over 4 KB are refused.
- **Rate limiting:** per IP per minute (6 species posts, 20 score posts, 120 reads), counted in KV.
- **Anti-cheat:** the sim is deterministic. With `VERIFY = "1"` the Worker **ignores the client's score** and re-runs the exact session from the share code, so a leaderboard entry is always the true score for that design. A run costs 0.1–0.8 s of CPU, which needs the paid Workers plan. With `VERIFY = "0"` scores are only range-checked (0–1000).
- **Weekly world:** the seed and biome are a pure function of the ISO week. The first 5 species submitted in a week are its fixed ghosts, so verified weekly scores are re-simulated against exactly the world players saw.

## Deploy (dashboard only, no terminal)

1. **Cloudflare dashboard → Workers & Pages → KV → Create namespace**, name it `biome`. Copy its ID into `wrangler.toml` (`id = …`).
2. **Workers & Pages → Create → Import a repository**, pick this repo and set the root directory to `worker`. Cloudflare builds it with `wrangler.toml`. The Worker imports the game's own simulation from `../src`, so the server and the client can never disagree.
3. In the Worker's **Settings → Variables**, optionally set `VERIFY` to `1` (paid plan) and `ALLOW_ORIGIN` to your game's origin, e.g. `https://you.github.io`.
4. In the game: **Settings → Server URL**, paste the Worker's `https://….workers.dev` URL.

If you do have a terminal: `cd worker && npx wrangler deploy`.
