# Feature checklist against the design doc (v0.9)

**Status key:**
- ✅ is in the build and covered by tests or smoke checks.
- 🟡 is partial (the note says what's missing).
- ⬜ is not in this build (gated or stated as such in-game).

**Build:** `main` at the v0.9 gap-closing commits (Oct 4, 2026). Design-doc changes are logged in §28.

| § | Feature | Status | Notes |
|---|---|---|---|
| 1–3 | Core loops: rounds → run → hub → meta | ✅ | The flow is title → Threshold Archive → Bronze Doors → Library run → bank → Archive. |
| 2.2 | Free full game on web + desktop | ✅ | Vite web build plus a Tauri v2 desktop build (`.deb` verified; launches to the title screen). |
| 4.1–4.9 | Melee: lights and heavies, combos, block/parry/perfect parry, dodge, finishers, Valor meter tiers, crowd tokens, hit feel | ✅ | Up to 3 melee attackers at once, and **2 ranged attackers through round 10** (3 after). |
| 4.10–4.11 | Guns: five firearms, ADS, recoil, active reload, heat | ✅ | |
| 4.12 / §7 | One magic projectile per hero | ✅ | All 10 heroes. |
| 5 | Starters: Christian, Wayward Prince, Natalie | ✅ | Full kits, skill trees and real sprite sheets. |
| 6 | Recruits: Edmund, Bard-prophet, Aseel, Kayfa, Stone, Amara, Walter | ✅ | Each has a full kit (magic, alt, 2 abilities, ultimate, passive), a Rank gate and a Recruitment Trial, a templated 3-branch skill tree, and a sprite: **Edmund, Kayfa and the Bard-prophet have real sheets** (verified in-game); the other four still use procedural sprites until their sheets land. **Talent nodes** (§28.8). **Aseel's Last Stand** is a real set piece: the basalt ledge against an 11-sword Orc line. **Walter** needs the real Library Map Secret plus the PERSON wheel. Round 20 still stands in for the Map Secrets of arenas 2 and 3, which are not built. |
| 7 | AI companions | ✅ | One slot at Rank 2, two at Rank 12, plus Duo Strikes. Orders come from the D-pad hold or the keyboard radial (follow / hold / focus / barricade / regroup). Down, revive and bleed-out are in, along with reward balance (Lone Vigil ×1.25, −10% per companion) and 50% Mastery XP. Companions fight with their kits but **don't use guns**. |
| 8.1–8.2 | Enemies: Orc warbands + the Soul's Servants (12 types) + the Masked Eight | ✅ | Sheets are in for the orc grunt, archer and brute, the Masked Eight (plus the hare mask), and three Soul's Servants: Hooded Servant, **Hook-Blade** and **Shadow-Chain Binder**. All are verified in-game (`screenshots/after/enemy_*.png`), and casters use the `cast` animation. The other masks wear the base sheet tinted per mask. Still procedural: the Bead-Thrower, Cultist Invoker, Borrowed Courier, Gray Hound and the other Orcs. Their sheets plug in through the manifest when they land. The Orc Brute is `[INVENTED]`, and its codex entry is marked `[INVENTED]`. |
| 8.3 | Round scaling | ✅ | **Endless (v0.8 §27):** count, HP, damage, speed, elite share and Brute mix rise with no ceiling. The only cap is 44 enemies alive at once. |
| 9.1 | Special rounds (Hound Night) | ✅ | Every 5th round that isn't a 10th. |
| 9.2 | The Masked Eight boss | ✅ | They recur every 10th round, harder each return, with the Open Stacks pincer and the mid-fight sky-machine crash. |
| 10.1–10.9 | Valor, weapon slots, War-Spoil racks, Paper-Bird Catalogue, Storm-Tempering Font I–III, Lothen Lamps, Pilgrim Sparks, barricades and repair, Firearm Arsenals | ✅ | The Font's Tier III needs Rank 18. War-Spoil racks don't restock the belt. |
| 10.10 | Gun handling scales with Rank | ✅ | |
| 11.1 | Arena 1: the Library of Barbelo (11 zones, 8 doors) | ✅ | |
| 11.2–11.3 | Arenas 2 and 3: the Tree and the Remembered Castle, the Pilgrim Road | ⬜ | **Gated "Coming soon"** at the Bronze Doors and in the unlock ledger. |
| 12 | Persistent loot: rarities, affixes, uniques, Pack, extraction, forge (upgrade/salvage/reroll) | ✅ | All three uniques are active, including the **Half-Moon Palm-Cut** (§28.7). Commissions are listed under §13. |
| 13 | Threshold Archive hub (11 stations), currencies, marketplace with dynamic pricing, Drift-Market auctions, sinks | ✅ | **Commissions** (Rank 20) are at the Exchange. The economy playtest is in docs/playtest-report.md. |
| 14 | Warden Rank, unlock table, Hero Mastery, skill trees, Wardens' Arts | ✅ | Every hero has **talent nodes** that change play (14 in all, §28.8). The other nodes are still stat boosts. |
| 15 | Skins at the Tailor's Alcove | ✅ | Palette-swap skins. |
| 16 | Difficulty: Pilgrim, Warden, Vigil (Rank 10), Legend (Rank 25) | ✅ | **Omens** come in Tier I at Rank 15 (including Hardcore Pilgrim) and Tier II at Rank 45, `[INVENTED]` (§28.4). |
| 17.1 | Challenges | ✅ | 3 daily + 3 weekly, seeded, at Parliament's Notice Board. |
| 17.2 | Map Secrets | 🟡 | The **Library** secret is built: *Restoration by Dispersed Word* and its Caiaphas's Strip. The Tree & Castle and Pilgrim Road secrets need arenas 2 and 3. So does the *Caiaphas's Strip of Names* Legendary as a secret reward (the unique drops normally). |
| 18 | UI/UX: HUD, results, pause, settings (7 tabs), codex, map, subtitles, intro cinematic | ✅ | **v0.8 HUD:** "Round N", "Enemies left" (counting the unspawned) and run Kills. |
| 19 | 2.5D sprite pipeline | ✅ | 8-direction sheets from a manifest, with procedural fallbacks for anything that hasn't landed. |
| 20 | Audio director, barks, music stingers | ✅ | |
| 21 | Own engine: TypeScript + WebGL2, ECS, fixed step, flow-field navigation, saves (v4, migration, export/import) | ✅ | |
| 22 | Mouse/keyboard and controller, rebinding, hot-swap prompts, aim assist / lock-on | ✅ | The 1+2 chord fires the Ultimate (a 90 ms chord window, fixed in v0.9). |
| 27.3 | **Local leaderboards** | ✅ | Highest round, total kills and score; all heroes plus a per-hero filter; top 20; personal-best highlight; on the Leaderboard board in the Archive and on the results screen. Entries are online-ready records, but nothing is uploaded. |
| 13 / 14 | Weekly Pilgrimage, commissions | ✅ | One seeded run a week with two fixed Omens on Vigil, plus a round-10 contract (§28.6). |
| 5.3 | Natalie balance | ✅ | 120 HP, Radiance Ward, a softer Overload and Force Shove iframes. Her bot mean round went from 6.3 to 9.8 (§28.2). |
| 6 | Recruit parity: Amara, Kayfa, Stone | ✅ | More HP and a damage-taken multiplier (Amara 140 HP / 70%, Kayfa 135 / 80%, Stone 135 / 85%). Bot mean round went from 7.5 / 7.2 / 7.7 to 10.2 / 9.7 / 9.7 (§28.10). |
| 11.1 | Soft-lock fixes | ✅ | Walled-off melee enemies follow the path instead of pushing into a wall; herding picks the threshold nearest by path; a repair pushes enemies out of the window (Aseel seed 1051, round 5 hounds). Covered by `tests/walled-off.test.ts` and a PLAYTEST-gated full replay. |

## Final release checks (Oct 4, 2026, ET)
| Check | Result |
|---|---|
| Full suite (`npx vitest run --exclude 'tests/playtest/**'`) | **197/197 passed** (33 files) |
| Browser smoke (`scripts/smoke.mjs` on the production build) | **30/30 passed** |
| Desktop `.deb` (`npm run tauri:build:deb`, rustc 1.99) | **Built**, 123.2 MiB; the binary launches |
| 10-hero playtest, 2 skilled + 1 average seed each, to round 10 | **30 runs, 0 soft-locks, 0 NaN**; the Aseel seed 1051 replay passes (see the playtest report) |
| Sprite sheets | Every manifest entry passes `tests/sprites.test.ts`; Kayfa, Edmund and the Bard-prophet verified in-game |

## What is left
Only two gaps remain:
1. **Arenas 2 and 3** (the Tree and the Remembered Castle, the Pilgrim Road) are out of scope for this release and show "Coming soon". The content tied to them waits with them: their Map Secrets, the Caiaphas's Strip of Names Legendary as a secret reward, and Echo Night.
2. **Four recruit sheets are still in progress with the art worker:** Aseel, Stone, Amara and Walter. They use procedural sprites until then, and each sheet plugs in through the manifest with no code change.

Accepted for this release rather than a gap: companions fight without guns. Enemy types without a sheet use procedural sprites in the same way.
