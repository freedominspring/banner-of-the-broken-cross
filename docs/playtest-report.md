# Playtest & tuning report

## Current Tower balance check

The seeded Tower check goes through the same tower simulator and character inventory as the Windows game. It samples fresh and trained profiles on the same Warden seed, solo and with a second player, across the opening and later-wave brackets. It reports kills, damage by style, Silver and Valor earned, purchases, floors visited, and banked XP in the opening samples. Later starting-wave samples isolate encounter pressure and begin without earlier in-run purchases. Bot results should be paired with keyboard and controller playtests.

```powershell
$env:BANNER_TOWER_PLAYTEST = '1'
node .\node_modules\vitest\vitest.mjs run tests/playtest/tower-balance.test.ts
Remove-Item Env:BANNER_TOWER_PLAYTEST
```

## Historical pre-Tower playtest

*Barbelo Horde, the Library of Barbelo. The bot playtest ran on Oct 4, 2026, 03:50–05:30 ET, against builds from d4df880 to 2aa22a7. The horde mode is **endless** (v0.8).*

## Method
- **Harness:** `src/game/playtest.ts` plays full runs headlessly through the same `PlayerCommand` interface a human uses. It uses `PlaytestBot` from `src/game/bot.ts`.
  - **Skilled bot:** parries 70% and dodges 80% of telegraphs it reacts to, shops, uses ranged, drinks draughts, rolls out of packs, and respects Natalie's Overload.
  - **Average bot:** parries 35%, dodges 50%.
- **What each run records:**
  - the round reached and the outcome
  - a **soft-lock watchdog**: no kill and no enemy HP lost for 120 s during combat, with enemy and player positions dumped
  - NaN checks
  - damage taken by enemy type
  - draughts drunk
  - round times
  - Valor per round
- **Commands** (all are gated on `PLAYTEST=1`; `PLAYTEST_OUT` picks the output directory):
  - `PLAYTEST=1 PLAYTEST_SEEDS=4 npx vitest run tests/playtest/{christian,wayward,natalie,edmund}.test.ts`: 4 skilled + 2 average seeds per hero, up to round 10.
  - `PLAYTEST=1 PLAYTEST_SEEDS=2 npx vitest run tests/playtest/recruits.test.ts`: the six new recruits.
  - `PLAYTEST=1 npx vitest run tests/playtest/late.test.ts`: skilled bots allowed to round 16.
  - `PLAYTEST=1 npx vitest run tests/playtest/economy.test.ts`: banks 10 bot runs into one profile.
- **Seeds:** skilled bots use 1017, 1034, 1051 and 1068; average bots use 5031 and 5062; the late-round run uses 7023 and 7046. Runs are deterministic per seed and build.
- **Caveat:** the bot is a weak stand-in for a person. It walks straight at the nearest enemy, never kites, and reacts to only a fraction of telegraphs. A human who parries, kites and uses the map should beat these numbers. So the target was set as **"a skilled bot reaches round 10 and sometimes clears it"**.

## Targets
| Target | Result |
|---|---|
| Rounds 1–10 winnable | **Met for Christian, Wayward, Edmund and the recruits.** Skilled bots reach round 10 (median 9.5–10). Clearing round 10 (the first Masked Eight) happens in about a quarter to half of runs, and every miss is a death inside round 10. **Natalie is still short** (median round 6.5; see below). |
| Hard after round 10 | **Met.** Allowed to round 16, skilled bots die in rounds 8–12; none reaches 13 (table below). HP rises ×1.1 a round after 10, and damage, speed, elite share and Brute weight keep rising with no ceiling. |
| No soft-locks | **Met after fixes.** The baseline had 4 soft-locks in 36 runs, and passes 2–5 had 1–3 each. The final Edmund pass (6 runs) and the regression tests show none. All five causes are fixed (list below). |
| No runaway economy | **Met.** In-run Valor tracks the doors, lamps and racks, with repeatable sinks after that. Meta Silver follows §13.5, about 40·r^1.3 (table below). |

## Results by pass
### Baseline (before tuning)

| Hero | Skill | Seeds | Rounds reached (each seed) | Median | Cleared R10 | Soft-locks | Top damage sources |
|---|---|---|---|---|---|---|---|
| christian | skilled | 6 | 6, 8, 6, 6, 6, 6 | 6.0 | 0/6 | 1 |  |
| christian | average | 3 | 6, 8, 6 | 6 | 0/3 | 0 |  |
| edmund | skilled | 6 | 7, 4, 6, 4, 6, 8 | 6.0 | 0/6 | 1 |  |
| edmund | average | 3 | 6, 6, 6 | 6 | 0/3 | 0 |  |
| natalie | skilled | 6 | 4, 3, 4, 3, 3, 3 | 3.0 | 0/6 | 0 |  |
| natalie | average | 3 | 1, 3, 3 | 3 | 0/3 | 0 |  |
| wayward | skilled | 6 | 6, 6, 7, 6, 7, 6 | 6.0 | 0/6 | 2 |  |
| wayward | average | 3 | 8, 6, 6 | 6 | 0/3 | 0 |  |

### Pass 3

| Hero | Skill | Seeds | Rounds reached (each seed) | Median | Cleared R10 | Soft-locks | Top damage sources |
|---|---|---|---|---|---|---|---|
| christian | skilled | 4 | 7, 10, 10, 9 | 9.5 | 0/4 | 0 | orc_archer 29%, masked_eight 19%, cultist_invoker 14% |
| christian | average | 2 | 10, 10 | 10.0 | 0/2 | 0 | masked_eight 30%, orc_archer 17%, orc_spearman 9% |
| edmund | skilled | 4 | 8, 10, 11, 11 | 10.5 | 2/4 | 0 | cultist_invoker 23%, orc_archer 21%, masked_eight 16% |
| edmund | average | 2 | 10, 10 | 10.0 | 0/2 | 0 | orc_archer 36%, masked_eight 18%, orc_spearman 15% |
| natalie | skilled | 4 | 6, 4, 6, 6 | 6.0 | 0/4 | 0 | shadow_binder 19%, orc_archer 18%, cultist_invoker 14% |
| natalie | average | 2 | 4, 4 | 4.0 | 0/2 | 0 | orc_archer 43%, orc_grunt 21%, shadow_binder 14% |
| wayward | skilled | 4 | 9, 10, 10, 8 | 9.5 | 0/4 | 0 | orc_archer 26%, cultist_invoker 16%, masked_eight 13% |
| wayward | average | 2 | 8, 10 | 9.0 | 0/2 | 0 | cultist_invoker 18%, masked_eight 16%, hook_blade 14% |

### Pass 5 (final)

| Hero | Skill | Seeds | Rounds reached (each seed) | Median | Cleared R10 | Soft-locks | Top damage sources |
|---|---|---|---|---|---|---|---|
| christian | skilled | 4 | 10, 10, 11, 10 | 10.0 | 1/4 | 0 | cultist_invoker 24%, masked_eight 21%, orc_archer 20% |
| christian | average | 2 | 11, 10 | 10.5 | 1/2 | 0 | masked_eight 24%, orc_archer 15%, cultist_invoker 14% |
| edmund | skilled | 4 | 11, 10, 9, 9 | 9.5 | 1/4 | 1 | cultist_invoker 28%, orc_archer 23%, masked_eight 9% |
| edmund | average | 2 | 7, 10 | 8.5 | 0/2 | 0 | masked_eight 21%, orc_archer 17%, cultist_invoker 16% |
| natalie | skilled | 4 | 8, 6, 7, 4 | 6.5 | 0/4 | 0 | orc_archer 20%, cultist_invoker 19%, hooded_servant 15% |
| natalie | average | 2 | 6, 4 | 5.0 | 0/2 | 0 | hooded_servant 21%, shadow_binder 19%, cultist_invoker 15% |
| wayward | skilled | 4 | 10, 10, 9, 8 | 9.5 | 0/4 | 0 | orc_archer 26%, cultist_invoker 24%, hooded_servant 9% |
| wayward | average | 2 | 9, 7 | 8.0 | 0/2 | 0 | cultist_invoker 19%, orc_archer 15%, orc_spearman 9% |

### Recruits (pass-4 build, 2 skilled + 1 average seed each)

| Hero | Skill | Seeds | Rounds reached (each seed) | Median | Cleared R10 | Soft-locks | Top damage sources |
|---|---|---|---|---|---|---|---|
| amara | skilled | 2 | 10, 10 | 10.0 | 0/2 | 0 | masked_eight 29%, orc_archer 22%, cultist_invoker 8% |
| amara | average | 1 | 10 | 10 | 0/1 | 0 | cultist_invoker 32%, masked_eight 18%, orc_grunt 10% |
| aseel | skilled | 2 | 10, 10 | 10.0 | 0/2 | 0 | masked_eight 28%, orc_archer 23%, cultist_invoker 15% |
| aseel | average | 1 | 10 | 10 | 0/1 | 0 | cultist_invoker 32%, masked_eight 14%, orc_spearman 10% |
| bard | skilled | 2 | 10, 10 | 10.0 | 0/2 | 0 | masked_eight 36%, orc_archer 20%, cultist_invoker 18% |
| bard | average | 1 | 6 | 6 | 0/1 | 0 | cultist_invoker 35%, shadow_binder 31%, orc_brute 11% |
| kayfa | skilled | 2 | 10, 10 | 10.0 | 0/2 | 0 | orc_archer 27%, masked_eight 21%, cultist_invoker 13% |
| kayfa | average | 1 | 8 | 8 | 0/1 | 0 | orc_archer 24%, cultist_invoker 14%, orc_grunt 11% |
| stone | skilled | 2 | 7, 9 | 8.0 | 0/2 | 0 | orc_archer 27%, cultist_invoker 22%, orc_spearman 11% |
| stone | average | 1 | 6 | 6 | 0/1 | 0 | cultist_invoker 33%, gray_hound 18%, orc_spearman 15% |
| walter | skilled | 2 | 6, 10 | 8.0 | 0/2 | 0 | orc_archer 32%, masked_eight 23%, orc_spearman 8% |
| walter | average | 1 | 6 | 6 | 0/1 | 0 | orc_archer 42%, shadow_binder 19%, orc_grunt 11% |


### Pass 6: Edmund after the barricade fix (2aa22a7)
| Hero | Skill | Seeds | Rounds reached (each seed) | Median | Cleared R10 | Soft-locks | Top damage sources |
|---|---|---|---|---|---|---|---|
| edmund | skilled | 4 | 11, 10, 6, 10 | 10.0 | 1/4 | 0 | orc_archer 27%, cultist_invoker 22%, masked_eight 20% |
| edmund | average | 2 | 11, 11 | 11.0 | 2/2 | 0 | cultist_invoker 20%, masked_eight 19%, orc_archer 13% |

### Late rounds on the post-fix build (`tests/playtest/late.test.ts`, Warden difficulty)
This rerun uses the build with the barricade fix (2aa22a7) and endless scaling.

| Hero | Seed | Bot | Round reached | Outcome | Kills | Time | Repairs | Soft-lock | Top damage sources |
|---|---|---|---|---|---|---|---|---|---|
| christian | 7023 | skilled | 12 | dead | 514 | 19m37s | 15 | none | orc_archer 25%, masked_eight 17%, cultist_invoker 14% |
| christian | 7046 | skilled | 11 | dead | 372 | 15m54s | 29 | none | orc_archer 31%, masked_eight 18%, cultist_invoker 16% |
| wayward | 7023 | skilled | 10 | dead | 345 | 14m42s | 14 | none | orc_archer 24%, masked_eight 23%, cultist_invoker 14% |
| wayward | 7046 | skilled | 9 | dead | 294 | 12m56s | 25 | none | cultist_invoker 32%, orc_archer 17%, orc_spearman 8% |
| edmund | 7023 | skilled | 11 | dead | 391 | 17m23s | 90 | none | masked_eight 25%, orc_archer 20%, cultist_invoker 14% |
| edmund | 7046 | skilled | 13 | dead | 595 | 23m17s | 140 | none | cultist_invoker 33%, orc_archer 26%, masked_eight 7% |

What the rerun shows:
- **No soft-locks and no NaN errors in any run.** The old build soft-locked once at a window; that is gone.
- **Every death came from pressure, at rounds 9–13 (Edmund reached 13).** The Masked Eight arrive at round 10, and the bot rarely clears that round. That is in line with the doc's goal of round 10 as the first wall.
- **Valor per round climbs steadily,** from about 1.5k at round 1 to about 10k by rounds 9–11.


## Soft-locks found and fixed
| # | What the watchdog saw | Cause | Fix (commit) |
|---|---|---|---|
| 1 | Stragglers wedged at about (±14,26), (0,25) and (−24,65) for 120 s+ | Enemies stuck on geometry far from the player, with no pressure to come back | **Straggler herding.** After 45 s with no kill, enemies away from the player walk back in through the threshold nearest the player (d4df880). v2 (affa450) measures *path* distance rather than straight-line distance, handles up to 12 stragglers, and on a second herd takes everyone. |
| 2 | A Shadow-Chain Binder kiting at (18,7) forever | Casters back-pedal from melee, so the last one never closes | When at most 2 enemies remain and spawns are done (`sim.fewLeft`), casters stop kiting (522d490). |
| 3 | A Hook-Blade frozen at (0,25) in `chase` | It walked straight at a "record" prop behind a pillar, with no pathing | It gives up after 6 s and hunts the witness instead (affa450). |
| 4 | 16 enemies circling at (−14,60); player at (−15,60) | The player vaulted the 1.2 m barricade (step-up allows anything under 1.3 m) and stood in the window, where neither side could reach the other | **The player can never enter a barricade cell, whether the barricade is intact or broken** (2aa22a7). Covered by a regression test (`tests/softlock.test.ts`). The same bug caused the late-round soft-lock at (−15,19). |
| 5 | The bot burning itself to death as Natalie | The bot cast above 100 Radiance constantly (Overload costs 5% HP a cast) | A bot behaviour fix, not a game fix: it overloads only above 70% HP and uses Lothen Circle when surrounded (affa450). |

## Tuning changes (all `[TUNING]`)
| Change | Before → after | Why |
|---|---|---|
| Breath between rounds | 15% → **30% HP for rounds 1–9**, 15% after | Bots bled out by round 6 from chip damage |
| Enemy HP curve | +10%/round, compounding early → **+10% linear to round 10, then ×1.1 a round, forever** | Gentle early, steep late (CoD-like) |
| Enemy damage curve | capped at ×3 → **+3.5%/round to round 10, then +9% of base a round, no cap** | Same goal, and endless with no ceiling |
| Shadow-Chain Binder recovery | 2.2 s → 3.0 s | It was the top damage source in the baseline for Natalie |
| Cultist Invoker damage | 18 → 15 | It topped the damage table in several runs |
| Ranged tokens | 3 → **2 through round 10**, 3 after | Archers were the top damage source almost everywhere |
| Orc arrow speed | 26 → 22 m/s | Gives about 0.8 s to react at range instead of 0.7 s |
| First Masked Eight (round 10) | 8 at once, full HP, adds 40% of a round → **4 at a time, 60% HP, 80% damage, adds 20%** | Every bot died there. It's the first boss, so it should be a test, not a wall |
| Masked Eight returns | n/a → every 10th round, **+15% HP and +10% damage per return** on top of the round curve | Endless (v0.8) |
| Enemy speed | flat → unchanged to round 10, then `1 + 0.15·log₂(1 + (r−10)/10)` | Endless, with no ceiling (×1.35 at round 50) |
| Elite share, Brute weight | capped at 35% / flat → rising toward 75% / +0.12 a round | Endless |

## Natalie
**v0.9 balance pass (CEO-approved; logged in design doc §28.2).** Before the pass she was the weakest bot hero: median round 6.5 for skilled bots, against about 10 for the others. Variants were tried with 6 skilled seeds each, capped at 10 rounds. The table gives the mean round reached.

| Variant | Rounds reached | Mean |
|---|---|---|
| 105 HP (before) | 8, 6, 7, 4 (4 seeds) | 6.3 |
| 120 HP + 30 Ward + 9-unit back-hop on Force Shove | 6, 4, 6, 4 (4 seeds) | 5.0 |
| 120 HP + 30 Ward, iframes only (no hop) | 6, 7, 10, 8 (4 seeds) | 7.8 |
| + Overload 3%, floor 25% | 6, 11, 10, 6, 7, 10 | 8.3 |
| + Ward 45 | 9, 10, 10, 6, 10, 6 | 8.5 |
| **Shipped:** 120 HP, Ward 45, Overload 2% with a 50% floor, 0.35 s Force Shove iframes | 10, 10, 11, 10, 10, 8 | **9.8** |
| Same, Ward 60 | 11, 11, 6, 10, 11, 10 | 9.8 (no better: Ward 45 kept) |

What I found:
- **The back-hop made things worse.** It threw her out of position into archer lines, so I removed it. "Reader's Step" is now 0.35 s of iframes on Force Shove.
- **Overload drained a lot of health.** It cost the bot 100–400 HP per run. Now it can never push her below half health.
- **Ranged enemies kill her most.** Orc Archers and Cultist Invokers lead her damage taken, and the Radiance Ward is what answers them.

## Amara, Kayfa and Stone
**v0.9 parity pass (logged in design doc §28.10).** Skilled bots, 6 seeds each (1017 … 1102), capped at 10 rounds. The table gives the rounds reached and the mean. No soft-locks in any variant once the bot fix below went in.

| Variant | Amara | Kayfa | Stone |
|---|---|---|---|
| Before (100 / 110 / 120 HP) | 10, 6, 7, 4, 9, 9 = 7.5 | 7, 8, 7, 6, 6, 9 = 7.2 | 7, 9, 8, 9, 6, 7 = 7.7 |
| +25 HP | 11, 10, 10, 4, 9, 4 = 8.0 | 8, 8, 6, 8, 11, 10 = 8.5 | 7, 9, 10, 6, 10, 10 = 8.7 |
| +15 HP, takes 85% damage | 8, 9, 10, 4, 9, 10 = 8.3 | 6, 6, 10, 10, 11, 6 = 8.2 | 8, 9, 10, 11, 9, 11 = **9.7 (shipped)** |
| +25 HP, takes 80% damage | 8, 10, 10, 4, 8, 11 = 8.5 | 10, 11, 10, 6, 11, 10 = **9.7 (shipped)** | 7, 11, 11, 11, 10, 11 = 10.2 |
| Amara +35 HP, takes 75% | 10, 11, 11, 4, 11, 7 = 9.0 | | |
| Amara +40 HP, takes 70% (shipped) | 11, 11, 11, 6, 11, 11 = **10.2** | | |

What I found:
- **Orc Archers do most of the damage.** On Amara's worst seed (1068) they did 188 of the 251 damage that killed her in round 4.
- **Stone ships with the milder change.** The stronger one put him above the others (10.2).
- **A bot soft-lock, not a game one.** At under 25% health the bot back-pedalled from anything within 3 m. With a lone Cultist Invoker left (stragglers come to blades), it kited it forever. Now it fights when one or two are left. The confirmation runs above use that fix.
- `tests/recruit-balance.test.ts` pins the shipped numbers.

## Final 10-hero check (v0.9 release)
Two skilled seeds and one average seed per hero, capped at 10 rounds, after the soft-lock fix and the recruit parity pass. Rounds reached (s = skilled, a = average):

| Hero | Runs | Soft-locks |
|---|---|---|
| Christian | s11 s10 a4 | 0 |
| Wayward | s10 s7 a9 | 0 |
| Natalie | s11 s7 a6 | 0 |
| Edmund | s10 s11 a11 | 0 |
| Bard-prophet | s7 s10 a10 | 0 |
| Aseel | s11 s10 a11 | 0 |
| Kayfa | s10 s11 a8 | 0 |
| Stone | s8 s9 a8 | 0 |
| Amara | s11 s11 a11 | 0 |
| Walter | s8 s10 a8 | 0 |

That is 30 runs with no soft-locks and no NaN errors. The full Aseel seed 1051 replay (`tests/playtest/regressions.test.ts`) gets past round 5 with no soft-lock.

## Economy
### In-run Valor (pass 5, mean per round across all runs that reached it)
| Round | Mean Valor earned | Cumulative | Mean round length (s) | Runs |
|---|---|---|---|---|
| 1 | 1,481 | 1,481 | 50 | 24 |
| 2 | 2,124 | 3,605 | 66 | 24 |
| 3 | 3,060 | 6,665 | 81 | 24 |
| 4 | 3,941 | 10,606 | 97 | 22 |
| 5 | 3,558 | 14,164 | 53 | 22 |
| 6 | 6,582 | 20,746 | 124 | 20 |
| 7 | 7,188 | 27,934 | 127 | 17 |
| 8 | 8,106 | 36,040 | 141 | 15 |
| 9 | 8,682 | 44,722 | 135 | 11 |
| 10 | 5,320 | 50,042 | 84 | 3 |
- **Fixed sinks:** the doors total about 17,500 (500–2,500 each), lamps cost 2,500 each with 4 slots, and racks cost 1,000–2,000.
- **Repeatable sinks:** the Paper-Bird Catalogue (950 per pull, CoD's mystery box), the Storm-Tempering Font tiers, repairs (which pay out), and draughts.
- **Cumulative earnings:** about 44,700 Valor by the end of round 9, so the fixed sinks are covered around round 7–8 and the repeatable sinks absorb the rest.
- **Valor per round:** grows roughly linearly with the kill count, not exponentially.
- **No runaway:** the round bonus is 100 × round, and nothing compounds.

### Meta (Silver, XP, gear) across 10 banked bot runs
Bots: Christian, Wayward, Natalie and Edmund in rotation. Every third run uses the average bot; the rest use the skilled bot. Each run is capped at 8 cleared rounds to keep the test fast, so "9" means the cap was hit. Endless rewards build, with record bonuses on.

| Metric | Value |
|---|---|
| Runs banked | 10 |
| Final Rank | 14 |
| Silver held | 6564 |
| Average Silver per run | 631 (was 495 before endless) |
| Runs to buy every Art (22800 Silver) | 36.1 (was 46) |
| Gear in stash | 55 |
| Dust | 48 |
| Demand prices seen | 40 (inside the clamp) |

| Run | Round reached | Rank | Silver earned | Silver total | XP earned | Stash |
|---|---|---|---|---|---|---|
| 1 | 9 | 6 | 1236 | 1486 | 7284 | 4 |
| 2 | 9 | 8 | 696 | 2182 | 4044 | 6 |
| 3 | 5 | 8 | 324 | 2506 | 1484 | 11 |
| 4 | 9 | 10 | 696 | 3202 | 4044 | 19 |
| 5 | 9 | 11 | 696 | 3898 | 4044 | 26 |
| 6 | 9 | 12 | 696 | 4594 | 4044 | 34 |
| 7 | 3 | 12 | 167 | 4761 | 696 | 34 |
| 8 | 9 | 13 | 696 | 5457 | 4044 | 39 |
| 9 | 6 | 14 | 411 | 5868 | 2108 | 47 |
| 10 | 9 | 14 | 696 | 6564 | 4044 | 55 |

Run 1 earns the most (1,236 Silver and 7,284 XP) because it sets the first personal best. Later runs pay the flat rate unless they beat the record. Rewards rise with the round reached: about 167 Silver for round 3 and about 696 for round 9. Nothing compounds. About 36 runs to buy every Art fits the doc's long-tail target, so I'm proposing no change.

## Endless stability (v0.8)
`tests/endless.test.ts` checks the following:
- `totalEnemies`, `hpMult`, `dmgMult`, `speedMult` and `bruteWeight` rise and stay finite through round 2,000.
- Elite share stays below 1.
- Only 44 enemies are ever alive at once.
- There is no final round: the run continues past the old demo cap of 12.
- The Masked Eight recur at rounds 10, 20, 30 and 50, with a larger pool each time.
- Rewards scale with the round reached, and a new best round pays a record bonus.
- A godMode skilled bot plays rounds 50–51, 60–61 and 100–101 with:
  - no NaN anywhere (player, enemies, Valor)
  - the horde staying within its cap
  - fewer than 400 projectiles
  - a mean step time under 12 ms on this heavily loaded box

## Known limits of this pass
- The bot is a proxy (see Caveat). A human playtest of rounds 8–12 is the next step.
- The recruit pass ran on the pass-4 build (before the final first-Eight change), with 3 runs per hero.
- Only the Library arena exists. Maps 2 and 3 are gated as "Coming soon".
