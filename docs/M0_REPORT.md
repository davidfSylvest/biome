# Milestone 0 report: is there depth?

**Verdict: PASS.** It passed on the fourth iteration of the systems. The first three attempts failed, and why they failed is the useful part of this report.

Run it yourself with `node tools/m0.mjs` (about 60 s, 12 seeds per arm). The raw output is in `docs/m0-output.txt`.

## Setup (as the spec asked)

- **3 traits:** size, speed, armour. Senses, breeding, lifespan and glow are fixed.
- **5 rule types:** flee, hunt, school, feed, rest. The conditions used are predator near, hungry, full and crowded.
- **10 bot species** across four diets: three filter-feeders, two grazers, three hunters and two scavengers.
- Each arm is 3 minutes of simulated time × 12 seeds. Score = survival (250) + biomass share (400) + food-web dependents (200) + ecosystem balance (150).
- **Pass bar:** one single-trait change must (a) move the score against the naive expectation, (b) do it by more than 1.5 pooled standard deviations, and (c) keep the seed-to-seed spread (CV) under 35% in both arms.

## The result

| Experiment | Naive expectation | Base → variant | Effect | Verdict |
|---|---|---|---|---|
| Grazer armour 1 → 4 | armour = survival | 670 → 479 | **−2.05 sd** | **surprising, significant** |
| Same change, **plus a seabed hunter** | armour = survival | 349 → 553 | **+2.17 sd** | expected, significant |
| Hunter size 2 → 4 | bigger = better | 326 → 443 | +1.81 sd | expected |
| Filter size 1 → 3 | bigger escapes more | 680 → 601 | −0.83 sd | surprising, below the bar |
| Hunter speed 3 → 5 | faster = more kills | 326 → 340 | +0.20 sd | noise |
| Filter speed 2 → 4 | faster = safer | 680 → 717 | +0.36 sd | noise |

**The headline:** the same one-trait change flips sign depending on the world it is released into. That's exactly what the pitch describes: "there is no best build, only the best build *against this world*".

### Why armour hurts in the base world (the explanation a player can find)
In the base world the only hunter that could crack a grazer (the Brute) lives in deep water, not on the seabed. Armour buys nothing there, but it isn't free:

- upkeep goes up by `armour × M` every tick, so each armour level costs as much as a quarter of the base metabolism;
- top speed drops by 2 per level, so the armoured grazer reaches the food patches last.

The event log shows the mechanism directly. With armour at 4, the player's grazer loses the patch race to the Nibbler and Mossback: *"Player crashed … starved because the food patches were stripped bare"*. Survival drops from 100% to 91%, and biomass share drops much further.

### Why it helps once a hunter patrols the seabed
Move the Brute to the floor and unarmoured grazers become prey. Armour 4 pushes the grazer's defence (14) above the Brute's bite (12), so the Brute *cannot eat it at all*. Survival goes from 40% to 93%, and the log shifts from "eaten by Brute" to the Brute starving: *"Brute crashed: starved after its prey (Hag) collapsed"*.

The player can learn this from the briefing screen ("is there a hunter at my depth that can crack me?") and confirm it from the death-cause log. That's the depth the spec asked for: surprising if you don't read the world, obvious once you do.

## What failed first, and what I changed

1. **Fear starvation (fixed).** Prey fled from every predator they could see, at any distance, never ate, and starved in a sea full of plankton. "Predator near" now means within 110 units, and filter-feeders still strain water at half rate while fleeing. *(Keep this in mind: a player who orders rule 1 "if predator near, flee" can still reproduce this effect in a hunter-dense world. That's a legitimate, explainable loss.)*
2. **Synchronised boom-bust (fixed).** Breeding was gated only on stored energy, which lags food supply, so every consumer overshot and crashed at about 0:25 in every run. This buried the player's choices in noise (grazer CV 43%). Animals now breed only when **the food around them** is plentiful.
3. **Coin-flip predation (fixed).** Each attack was a dice roll, so outcomes were luck-heavy. Attacks now deal **deterministic wounds** (chance + 300) that heal over time. A kill follows from bite against defence, speed difference and schooling, not from a lucky seed. This one change cut grazer-arm CV from 35% to 14%.
4. **Other balance fixes along the way:** plankton recovering from near-zero was too slow (added an inflow term); schools ignored food entirely; instinctive breeding only fired during the feed action; patches could spawn inside rocks; hunters with no handling time and no satiation emptied the sea in 20 seconds.

## Honest caveats

- **Speed is weak in the core world.** Hunter speed 3 → 5 and prey speed 2 → 4 are both noise. Speed is double-edged by design (escapes vs starves), and here the two edges cancel. In the full game, speed matters more through the lunge window, sense ranges and land movement, but I would still look at speed's upkeep curve in a later pass.
- **Hunter score spread is CV 14–22%.** That's acceptable for 3-minute runs but not tight. Ranked arenas use a fixed seed per arena, so a given build always gets the same score, which is fair, but a build's score under a *different* seed can move ±20%.
- **Determinism:** the same seed and species give a byte-identical checksum across runs (`tools/m0.mjs` checks this first, and `test/determinism.test.mjs` checks it in CI). There is no `Math.random`, no trig and no float division in the sim.
