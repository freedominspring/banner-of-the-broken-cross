# THE BANNER OF THE BROKEN CROSS — *Barbelo: The Endless War*
## Horde Mode Game Design Document

> **Working title:** *The Banner of the Broken Cross: Barbelo* (game adaptation of Joseph Leo Hickey III's novel series *The Banner of the Broken Cross*, Books 1–2)
> **Document version:** 0.9 (release gap-closing: the 1 + 2 chord fix, Natalie's balance pass, AI companions, Omens and Hardcore, Library Map Secrets, the Weekly Pilgrimage and commissions, the Half-Moon unique, deeper skill nodes, and Aseel's and Walter's set pieces; see §28) · v0.8 (horde mode is **endless**: no final round, open-ended scaling, recurring Masked Eight, record rewards; HUD counters and local leaderboards; see §27), Oct 4, 2026 · v0.7: consistency fixes (the Soul's Servants, binding authority, rules for the Scouting Slip, dousing, Consumed and the controller Codex)
> **Owner:** Tiny Tim (author of both novels) · **Prepared by:** Chief of Staff (Grok Bot)
> **Status:** Draft for review. The lore comes from Book 1 (*The Storm of the Worlds*) and Book 2 (*The Dreadful King of Hell*).
> **Rights & approval:** Tiny Tim is the author of both novels and **approves using the characters, quotations and anything else from the books** in the game, including the public builds. Game-original (invented) content such as the guns is also approved. This design doc itself is an internal working document.

---

## How to read this document

- **`[B1 chN]` / `[B2 chN]`** cite the source chapter in Book 1 or Book 2 for a piece of lore.
- **`[INVENTED]`** marks game-original content that is invented or extrapolated because the books don't cover it. **It's approved by the author** and can be revised freely.
- **`[FAITH RULE: FINAL, §23]`** marks faith-content handling that has been **approved and finalized** (§23).
- **`[TUNING]`** marks numbers that are starting values for prototyping. They are meant to be changed after playtests.
- **`[OPEN]`** marks a decision that Tiny Tim still needs to make (§24.2). **None remain as of v0.4.**
- **Decision log (Oct 3, 2026):** faith rules final · starters confirmed (Christian, Wayward Prince, Natalie) · horde mode is non-canon · runs start in the Library of Barbelo (Map 1 and the vertical slice) · Blender approved as an offline tool · loot is kept on death by default, and Hardcore is an optional mode.
- **Decision log (v0.7, Oct 4, 2026):** the servant faction is **the Soul's Servants** (they answer the Ship-wrecked Soul, `[B1 ch32]`) · §22 is authoritative for bindings · the Scouting Slip is once per round · dousing = hold Interact while carrying water · Consumed after 5s at max Wrath or 3 Send Backs in 10s · controller Codex = View/Select · Banquet Hall opens only from the Central Reading Hall.
- **Decision log (v0.6, Oct 4, 2026):** lore review applied (all P0, compatible P1) · **Orc hordes kept**, with the Soul's Servants added as a parallel Library faction · runs start in the **Burned Wing** with the Bronze Doors behind you · Cage Fourteen and Salome moved to the hub · kit reworks for Christian, Wayward, Natalie and Bard-prophet · §23 fixes (the Sparrow, the Speaking Book chamber, shelves) · Jump added, Interact unified, Codex moved to B, subtitles mandatory. The full list for engineering is in **§26**.
- **Decision log (v0.5, Oct 3, 2026):** Tiny Tim is the author and approves all book content (characters, quotations, everything) · the **public browser build is the full game** · book quotations are used in barks, codex entries and loading screens · consoles stay not planned · faith rules stay final.
- **Decision log (v0.4, Oct 3, 2026):** the full game is free for anyone who has the files (no store, no DLC, every skin earned in-game) · the browser build is public (the full game since v0.5, §2.2) · **firearm arsenals** are deep-map wall-buys whose handling scales with skill and Warden Rank (§4.10–4.11, §10.9–10.10) · every hero has a **magic projectile** (§4.12) · sprites are **AI-generated** with a consistency pipeline (§19.2) · SIL OFL fonts approved · gore toggle approved as an option.
- This document covers the **first game mode, Horde Survival**. It also defines the shared systems (combat, heroes, loot, economy, progression) that later modes will reuse, such as a story campaign or co-op.

---

## Table of Contents

1. Vision & Pillars
2. Game Overview (incl. free distribution, web & desktop)
3. Core Loops
4. Combat System (incl. guns, gunfeel & magic projectiles)
5. Heroes: Starter Roster
6. Heroes: Unlockable Roster
7. AI Companions
8. Enemies & Round Scaling
9. Special Rounds & Bosses
10. Horde Mode Structure: Valor, Mid-Run Weapons, Firearm Arsenals, Upgrades, Lamps, Traps
11. The Barbelo Arenas & Their Doors
12. Loot & Itemization (Persistent)
13. The Threshold Archive Hub, Marketplace & Economy
14. Progression: Warden Rank (Account Level), Unlock Table, Hero Mastery, Skill Trees
15. Skins & Cosmetics
16. Difficulty, Omens & Replayability
17. Challenges, Achievements & Map Secrets
18. UI / UX Screens
19. Art Direction & the 2.5D Sprite Pipeline
20. Audio
21. Technology: Our Own Engine (TypeScript + WebGL2, Tauri desktop)
22. Input & Controls (Mouse + Keyboard and Controller)
23. Adapting the Books: Tone, Faith Content & Invented Content
24. Risks & Decisions
25. Production Plan: Workstreams, Milestones & Agent Assignments
26. Changelog v0.6: Gameplay Systems Changed (for engineering)
27. Changelog v0.8: Endless Horde, HUD Counters & Leaderboards (for engineering)
28. Changelog v0.9: Release Gap-Closing (for engineering)
- Appendix A: Tuning Tables
- Appendix B: Lore Reference (from the books)

---

## 1. Vision & Pillars

### 1.1 Elevator pitch
A single-player **2.5D hack-and-slash horde survival game**. You stand in **Barbelo**, the realm where universes merge into one plane and where the Eighth King's forces wage eternal war against those who follow the angels of God. Every run begins in the endless Library. From there you hold it and, later, the Magical Tree and Remembered Castle and the Pilgrim Road against escalating waves of Orcs, masked servants, cultists, and worse. The combat is fast, crunchy, and combo-driven, in the spirit of the Xbox-era *The Two Towers* and *Return of the King* games. The structure borrows from *Call of Duty Zombies*: you open the map, hunt for power-ups, and survive "one more round." Underneath it all is a deep RPG progression layer, with loot you keep, a living marketplace, skill trees, and a growing roster of heroes.

### 1.2 Design pillars
| # | Pillar | What it means | Litmus test |
|---|---|---|---|
| 1 | **Every swing feels heavy** | Hitstop, screen shake, sprite smears, gore and sparks, readable enemy reactions. | Is killing a single grunt satisfying with sound off? |
| 2 | **One more round** | Escalating tension, clear risk vs reward, and the map opens up as you go. | Do playtesters voluntarily keep going after the run "should" end? |
| 3 | **You always walk away stronger** | Every run pays out persistent progress (XP, loot, gold, unlock progress), even a failed one. | Does a 5-minute loss still feel worthwhile? |
| 4 | **Mastery beats gear** | Gear raises the ceiling, but parries, combos, and positioning decide the run. | Can a skilled player at item level 1 beat round 15? |
| 5 | **Heroes play differently** | Each hero changes how you fight, not just the numbers. | Can you tell which hero is played from a 5-second clip? |

### 1.3 What we take from the inspirations (and what we fix)
| From *Two Towers / Return of the King* (Xbox) | We keep | We improve |
|---|---|---|
| Speed vs Fierce attacks, combo strings bought between levels | ✔ Light/Heavy combos bought at the Wardens' Gallery | Deep per-hero skill trees, not just a flat combo list |
| Parry and ranged attacks | ✔ Parry, perfect parry, ranged | Parry rewards scale with skill (riposte, deflect) |
| Perfection meter (Fair → Perfect) with XP bonus | ✔ "Valor Meter" with tiers | The meter also powers abilities, not just XP |
| Killing downed enemies | ✔ Finishers / executions | Each hero gets a distinct finisher set, and some are unlockable |
| Linear levels with XP | ✘ | Persistent loot, a marketplace, unlockable heroes, and endless rounds |

| From *CoD Zombies* | We keep | We adapt |
|---|---|---|
| Round-based escalating waves | ✔ | Waves have tactical *compositions* (shield walls, archers, sappers) |
| Points for kills, spent on doors and weapons | ✔ "Valor" currency | Spent on gates, war-machines, blessings, and armory racks |
| Wall-buys | ✔ "War-Spoil Racks" | Weapons left from Barbelo's endless war, out of many worlds |
| Mystery Box | ✔ "The Paper-Bird Catalogue" | The Library's paper birds deliver a random weapon, "occasionally to the wrong century" `[B1 ch7]` |
| Perk-a-Colas | ✔ "Lothen Lamps" | The scattered family of resistance lamps `[B1 ch8]` |
| Pack-a-Punch | ✔ "Storm-Tempering Font" | Fire calls the Storm's lightning and water gives it a shore `[B1 ch5]` |
| Easter-egg quests | ✔ "Map Secrets" | E.g., the seven Crown shards' tones. These reward heroes, lore, and cosmetics |

---

## 2. Game Overview (incl. free distribution, web & desktop)

| Field | Value |
|---|---|
| Genre | Action hack-and-slash / horde survival / light ARPG |
| Mode in scope | Horde Survival (single-player, plus optional AI companions) |
| Players | 1 (with up to 2 AI companions) |
| Camera | Third-person, behind the shoulder and slightly elevated (ROTK-style "chase cam"). It moves in to an **over-the-shoulder aim camera** for guns and magic (§4.11). Optional higher "tactical" zoom. |
| Visual style | 2.5D: low/mid-poly 3D world, with characters as 8-direction billboard sprites pre-rendered from 3D models |
| Platform target | **Desktop (full game, free):** Windows, macOS, Linux and Steam Deck through Tauri. **Browser: the full game, public** (§2.2). Controller is a first-class input. Consoles are not planned (§2.2) |
| Session length | 10–45 min per run (most runs end between rounds 10 and 25) |
| Price | **Free.** Everything is free for anyone who has the files. No store, no DLC, no microtransactions, and every skin is earnable in-game |
| Rating target | Teen by default (stylized blood, no dismemberment). **Gore toggle (approved):** an optional setting, off by default, that adds heavier blood and Orc dismemberment. Servants still burst into smoke, ash or water `[B2 ch23]` |

### 2.1 Setting snapshot (from the books)
> **Barbelo** is "a dangerous realm frequented by angels, torn by eternal warfare between the forces of the Eighth King of Hell and those who follow the angels of God... a place where the very fabric of existence sinks into itself, a merging of universes... an endless library with mile-high shelves... a vast desert, and a rainforest, all somehow within a mile's walk." (Bard-prophet, `[B1 ch2]`)

The **Dreadful King of Hell**, also called **Paimon** or the **Eighth King**, has possessed **Peter** and rules Dominion Earth through the **Magisterium** under the **Banner of the Broken Cross**. When he could not command the **Crown of King David**, he shattered it and cast the fragments into Barbelo `[B1 ch5]`. His Orc "brethren," cultists, and servants fight his war. **In horde mode the Orcs are the Eighth King's war-host in Barbelo's eternal war** `[INVENTED]`. Caiaphas calls them "the brethren," whose "numbers are endless and there are more and more arriving" `[B1 ch14]`, and they hold the line at the flaming pool `[B2 ch40]`. Because Barbelo is "torn by eternal warfare" `[B1 ch2]`, the King's endless brethren are sent through every breach the war tears open. Paimon's **servants** are the Library's native attackers in the books `[B1 ch12, ch31–32]` `[B2 ch12]`, and both factions fight side by side in the Library (§8.1).

**Non-canon by design (FINAL):** Horde mode is its **own, non-canon experience**. It uses the books' characters, factions, magic, and the Barbelo setting, but it is **not tied to any point in the story's timeline**. Heroes can fight side by side in any combination, and nothing in a run implies what happens in the novels. The in-world premise is simple and timeless. Barbelo's war is described as *eternal* `[B1 ch2]`. Its Library sits on a threshold, the **Bronze Doors**, that joins it to the Eternal City's forbidden library `[B2 ch15]`. Heroes gather on the city side of that threshold, step through into the Library of Barbelo, hold the ground as long as they can, and come back with what they found.

### 2.2 Distribution: the full game, free, on web and desktop (decision)
- **The full game is free.** Anyone who has the files can play everything. There's no price, no store, no DLC and no microtransactions, and every cosmetic is earned in-game (§15).
- **Two builds, same full game** from one codebase (§21.1). There are no content limits in either:
  - **Public browser build:** playable in any WebGL2 browser (Chrome, Edge, Firefox, Safari 17+) with KB+M or a controller.
  - **Desktop build:** Tauri for Windows, macOS, Linux and Steam Deck.

| Topic | Value |
|---|---|
| Content | Everything: all arenas, heroes, modes, ranks, marketplace and cosmetics, in both builds |
| Saves | Browser: IndexedDB. Desktop: app data files (§21.13). A **profile export/import file** moves a profile between builds |
| Book content | Book quotations are used in-game in **barks, codex entries and loading screens** (author-approved) |
| Loading | First load ≤ 150 MB in the browser, then each arena streams on demand and is cached for offline replay |
| Data | No telemetry unless the player opts in |

**Consoles:** not planned. Console SDKs are proprietary and need paid dev kits, which conflicts with the open-source-only rule (§21.1). We'll revisit this after launch.

---

## 3. Core Loops

### 3.1 Loop overview
```mermaid
flowchart LR
    A[Hub: The Threshold Archive<br/>Eternal City side of the Bronze Doors] -->|Pick hero, loadout, companions, Omens| B[Horde Run]
    B --> C{Run ends<br/>death or extraction}
    C --> D[Results: XP, Gold, Loot, Renown, Challenges]
    D --> E[Marketplace: buy / sell / auction]
    D --> F[Wardens' Gallery: skill trees & combos]
    D --> G[Forge: upgrade, salvage, reroll]
    D --> H[Wardrobe: skins]
    E --> A
    F --> A
    G --> A
    H --> A
```

### 3.2 Moment-to-moment loop (seconds)
**Read** the enemy (telegraph, shield, archer) → **Act** (combo, parry, dodge, ranged) → **Reward** (hitstop, kill, Valor points, meter gain) → **Reposition** → repeat.

### 3.3 Round loop (minutes)
```mermaid
flowchart TD
    R1[Round starts: war horn] --> R2[Waves spawn from active spawn gates]
    R2 --> R3[Fight: earn Valor & meter, enemies drop loot]
    R3 --> R4[Last enemy dies]
    R4 --> R5[Intermission 20-30s]
    R5 --> R6[Spend Valor: open gates, repair barricades,<br/>light Lothen Lamps, buy War-Spoils, arm traps,<br/>roll the Paper-Bird Catalogue, Storm-Tempering Font]
    R6 --> R7{Extraction available?<br/>every 5 rounds}
    R7 -->|Stay| R1
    R7 -->|Extract| X[Bank run with bonus]
```

### 3.4 Run loop (one session)
1. In the Threshold Archive (hub), choose a hero, a loadout (persistent gear plus 2 equipped abilities plus a consumable belt), companions, a Barbelo arena, difficulty, and Omens. Then step through the Bronze Doors. **Every run begins in the Library of Barbelo**. Later arenas are reached through the Library's far thresholds (§11).
2. Survive rounds. Valor (in-run currency) grows and the map opens.
3. Every 5th round brings a **Special Round**. Every 10th round brings a **Boss Round**.
4. After each special or boss round, the **Bronze Door relation** opens (extraction). Extract to bank everything with a bonus, or keep going for bigger rewards.
5. Death ends the run. All loot already collected is kept (see §12.7 for the "Pack" rule).

### 3.5 Meta loop (days/weeks)
Raise **Warden Rank** (one account-wide player level) → it unlocks heroes, arenas, modes, market tiers, and skill-tree tiers → level each hero's **Mastery** and buy combos and skills → collect and upgrade gear → push higher rounds → earn prestige skins and titles.

---

## 4. Combat System (incl. guns, gunfeel & magic projectiles)

### 4.1 Controls (summary)
Both **mouse + keyboard** and **controller** are first-class. The full binding tables, rebinding, hot-swap, aim assist, and accessibility are in **§22**. In short: Light = LMB / X(□), Heavy = RMB / Y(△), Parry-Block = Shift / RB(R1), **Jump = Space / A(✕)**, Dodge = Left Alt / B(○), **Interact (buy, repair, Font, revive, finisher) = E / X(□)** (hold to confirm purchases), Abilities = 1–2 / LB+X·Y, Ultimate = T / LB+RB, Lock-on = Tab / R3. **Ranged (guns and magic, §4.10):** KB+M switches modes with the mouse wheel or Q, then RMB aims and LMB fires. On controller, LT aims and RT fires at any time, and D-pad ↑ picks Gun A, Gun B or Magic. Reload is R / X while aiming.

### 4.2 Resources
| Resource | Max (base) | Regen | Used for | Notes `[TUNING]` |
|---|---|---|---|---|
| **Health** | 100–160 (by hero) | None (potions, kill-leech, blessings) | Survival | Under 20% HP: "Desperation" grants +15% damage |
| **Stamina** | 100 | 30/s after a 0.6s delay | Dodge (20), block hits (5–25), sprint (10/s), heavy charge (10) | When empty, "Winded" for 1.5s with slowed regen |
| **Focus** | 100 | +4 per hit landed, +15 per perfect parry, 2/s passive | Abilities (25–60) | Natalie's Focus is replaced by **Radiance** (see §5.3) |
| **Valor Meter** | 4 tiers | Builds from varied, unhit combat | XP/Gold multiplier and Ultimate | See §4.6 |

### 4.3 Attack set
- **Light strings:** up to 5 hits (L-L-L-L-L). Each hit is about 0.30–0.45s and can be cancelled into dodge after the active frames.
- **Heavy:** one slow strike (0.8s). Can be charged up to 1.2s for +60% damage and guard break.
- **Combo branches:** mixing L and H makes named combos. Starters know 3 combos. More are **bought** at the Wardens' Gallery (ROTK-style), and advanced combos are unlocked through skill trees.
  - Example (Christian): `L-L-H` *Monument Haul*: shoulder-check that stuns shields. `L-H-H` *Cleaving Arc*: 270° sweep. `H-H` *Overhead Crusher*: knocks down.
- **Launcher / air:** some heroes can pop light enemies (hounds, Hooded Servants) into the air for juggles (`H` while sprinting).
- **Ranged:** every hero has an always-available **magic projectile** with an alt-fire (§4.12), plus any **guns** bought from deep-map Arsenal racks (§10.9). Bows and thrown Spoils use limited ammo, restocked at their racks.
- **Animation cancel rules:** attacks can be cancelled into dodge or parry after the *active* frames. Recovery frames can only be cancelled by abilities that have the "Flow" tag. This keeps commitment meaningful.

### 4.4 Defense
| Mechanic | Window `[TUNING]` | Result |
|---|---|---|
| **Perfect Parry** | 0–150 ms before the hit lands | Enemy staggered for 1.2s, +15 Focus, Valor bonus, opens a **Riposte** (tap Interact = instant crit) |
| **Parry (late)** | 150–300 ms | Full block, no stamina cost, small stagger |
| **Block (hold)** | Continuous | Blocks frontal 120°. Costs stamina per hit. Guard breaks when stamina hits 0 |
| **Dodge Roll** | 0.25s i-frames in a 0.55s roll | 20 stamina. A "Perfect Dodge" (within 100 ms of a hit) slows time to 50% for 0.5s once per 8s |
| **Unblockable attacks** | Red flash telegraph | Must be dodged (troll slams, warlord charges) |
| **Arrows** | n/a | Can be blocked by shields. Perfect-parried arrows are deflected back at the shooter (with the Wardens' Arts skill) |

### 4.5 Hit feel ("juice") targets
- **Hitstop:** light 40 ms, heavy 80 ms, finisher 150 ms, perfect parry 120 ms.
- **Screen shake:** scaled by damage and capped low. Can be toggled in accessibility settings.
- **Sprite hit flash:** 1 frame of white. Knockback is 0.5–3 m depending on enemy weight class.
- **Smear frames:** baked into attack sprites. Weapon trail VFX are drawn as 3D ribbons so they stay smooth regardless of sprite frame rate.
- **Gore/particles:** dark blood for Orcs. Servants that are "not bodies" `[B2 ch23]` burst into smoke, black water, or ash rather than blood, which keeps the rating manageable. Sparks on armor. Dust on knockdown.
- **Audio layering:** whoosh + impact + material (flesh/metal/wood) + enemy vocal.
- **Guns and magic** have their own full feel spec in §4.11.

### 4.6 Valor Meter (our "Perfection meter")
Inspired by ROTK's Fair/Good/Excellent/Perfect, the meter fills from **varied** combat and drains when you take damage or stay idle.

| Tier | Fill needed | Reward while active `[TUNING]` |
|---|---|---|
| **Fair** | 0 | ×1.0 XP / Gold |
| **Good** | 100 | ×1.25 XP / Gold, +5% move speed |
| **Excellent** | 250 | ×1.5 XP / Gold, +10% attack speed |
| **Perfect** | 450 | ×2.0 XP / Gold, weapon glows, attacks cleave, **Ultimate available** |

- **Gains:** kill +10, combo finisher +15, perfect parry +25, finisher/execution +20, variety bonus +50% if your last 3 kills used different attack types.
- **Losses:** getting hit = −25% of current fill. 5s without hitting anything = −5% per second.
- **Ultimate ("Last Stand"):** spending a full Perfect meter triggers the hero's ultimate (see the hero kits). The meter then resets to Fair.

### 4.7 Finishers & executions
- Enemies knocked down (by heavy hits, bashes, or explosions) show a **skull prompt** for 2s. Interact performs a quick finisher. It's invulnerable during the animation, heals 3% HP, and gives +20 Valor Meter.
- Elites and bosses at <15% HP that are staggered (parry or guard break) show a **cinematic finisher** prompt. It's a short animation with a camera punch-in, and it gives an extra loot roll.
- Each hero starts with 2 finishers. More can be unlocked (skill tree, challenges, Map Secrets) and are cosmetic only.

### 4.8 Damage model
```
Damage = (WeaponBase × MoveMultiplier + FlatBonus)
         × (1 + Σ%DamageBonuses)
         × CritMultiplier (if crit; base 1.5×)
         × (1 − TargetArmorReduction)
         × WeaknessMultiplier (1.0 / 1.25 for exploited element / 0.5 resisted)

ArmorReduction = Armor / (Armor + 50 × TargetLevel)   // soft cap, never 100%
```
- **Damage types:** Physical (Slash/Pierce/Blunt) and Elemental (Fire, Frost, Storm, Radiant, Shadow). Blunt staggers armored enemies more. Pierce ignores 25% of shield block. `[TUNING]`
- **Status effects:** Bleed (DoT), Burn (DoT + panic), Chill (slow → Freeze at 5 stacks), Shock (chains), Sunder (−armor), Stagger (interrupt).

### 4.9 Crowd-combat rules (keeps hordes fair)
- **Attack tokens:** at most 3 melee enemies (4 on Legend) may actively attack the player at once. Others circle, posture, or reposition. Ranged enemies have their own pool of 3 tokens.
- **Telegraphs:** every enemy attack has a readable wind-up of at least 300 ms. Elite attacks wind up for 500+ ms.
- **Off-screen warnings:** an edge-of-screen indicator shows when an off-screen enemy commits an attack, colored by attack type (white = parryable, red = unblockable, yellow = ranged).

### 4.10 Ranged combat: melee, guns and magic (one hero, three modes)
Every hero always has three ways to fight, and switching between them is fast and fluid:

| Mode | What it uses | Where it comes from |
|---|---|---|
| **Melee** | Signature weapon or a melee Spoil | Always available (§5, §10.3) |
| **Gun** | Up to 2 firearms held in the Spoil slots | Bought from **Firearm Arsenal** racks deep in each map (§10.9) |
| **Magic** | The hero's **magic projectile**, which never runs out of ammo and spends the hero's resource | Always available (§4.12) |

- **Controller:** melee stays on the face buttons and ranged stays on the triggers, so you never "enter a mode". Hold **LT** to aim the active ranged weapon (a gun or magic) and press **RT** to fire. Release LT and the face buttons are melee again. **D-pad ↑** cycles the active ranged weapon (Gun A → Gun B → Magic).
- **Mouse & keyboard:** both mouse buttons are needed for melee (light/heavy), so KB+M uses explicit modes. **Mouse wheel** cycles Melee → Gun → Magic. **Q** quick-swaps between melee and the last ranged weapon, and **holding Q** opens a weapon radial. In Gun or Magic mode, **RMB** aims and **LMB** fires. Full tables are in §22.2–22.3.
- **Switch speed `[TUNING]`:** melee ↔ magic 0.15s, melee ↔ pistol 0.25s, melee ↔ long gun 0.35s, heavy guns 0.5s. A **dodge** or **parry** works from every mode and never waits for a swap. A swap can be buffered during recovery frames (§21.8).
- **Weapon-weave bonus:** the Valor Meter (§4.6) rewards variety. A kill with a different mode than the previous kill adds +10% meter gain, so the best players flow between sword, gun and spell rather than camping one.
- **Guns vs. melee balance:** guns hit hard at range but cost Valor for ammo and sit deep in the map. Melee builds meter fastest and heals through finishers. Magic is the free, always-on middle ground.

### 4.11 Gunfeel specification (third-person, 2.5D)
**Goal:** picking up a gun and firing it should feel as heavy and satisfying as a perfect parry. Every number below is `[TUNING]`, and every feedback channel has an accessibility slider (§22.9).

**Picking it up (the "first draw" moment)**
- Hold **Interact** at a chalk-outlined Arsenal rack for 0.4s. The outline flares and the hero lifts the gun off the rack with a weapon-specific **draw sound** (a bolt rack or a flint cock). The camera eases 5% closer for 0.3s, and the ammo counter slams onto the HUD with a short stinger.
- The first purchase of each gun in a run plays a 0.6s **inspect flourish**, which can be cancelled by firing. You can always **fire within 150 ms of the draw ending**, so there's no dead time.

**Over-the-shoulder aim (ADS)**
| Parameter | Value |
|---|---|
| Hip camera | The normal chase cam (§2) |
| Aim camera | Shoulder offset 0.55m right, 0.35m up. FOV 70° → 55° (1.3× zoom). Heavy guns 60°, Rail-Lance 35° |
| ADS transition | 120 ms (pistols, magic) to 220 ms (heavy), ease-out curve |
| Shoulder swap | Mouse 5 / H, or R3 while aiming. 150 ms slide |
| Move speed while aiming | 70% (pistols/magic), 55% (rifles), 40% (heavy) |
| Character facing | Snaps to the aim direction. The upper body uses an **aim overlay** with 16 yaw × 5 pitch poses (−30°, −15°, 0°, +15°, +30°/45°), so the gun never "jumps" between the 8 body directions (§19.2) |
| Third-person parallax fix | The aim ray comes from the camera, and the fire ray from the muzzle to the aim point. If the muzzle is blocked within 1.5m, the crosshair shows a "blocked" tick so you never shoot a wall by surprise |
| Camera collision | The camera pushes in smoothly near walls and shelves. It never clips through stacks in the Library |

**Crosshair & bloom**
- Dynamic crosshair: four ticks whose gap equals the **current spread cone**. A centre dot is always visible. Shotguns show a ring sized to the pellet spread, and the Rail-Lance shows a closing charge ring.
- **Bloom:** each shot adds spread, which recovers after a short delay. Spread is smallest while aiming and standing still. Moving, jumping and dodging widen it. First-shot accuracy is always perfect while aiming (the reward for discipline).
- **Spread `[TUNING]`:** aimed base 0.2°–1.0°, hip ×3, moving ×1.5. Bloom per shot 0.3°–1.2°, recovering at 6–12°/s after 80–150 ms. **Handling** (§10.10) scales all of these.

**Hit markers & confirmation**
| Event | Marker | Sound | Notes |
|---|---|---|---|
| Body hit | White ✕, 120 ms | Soft thud tick | Size scales slightly with damage |
| **Weak-spot hit** | Yellow ✕ + small spark | Bright "tink" | Weak spots: heads, mask eyeholes, wraith joints, revealed bindings (§10.5) |
| Kill | Red ✕, 180 ms, slight expand | Kill thunk + enemy vocal cut | Optional floating damage numbers |
| Armor/shield block | Grey half-✕ | Metal clank | Tells you to switch to melee or a guard-breaker |
| Spell-eaten (Christian's sword absorbing magic, enemy wards) | Blue ring | Hiss | |

**Recoil**
- Two layers:
  - **Visual kick:** a camera pitch/yaw impulse on a critically damped spring. It returns about 80% on its own, so the player only corrects the remaining 20%.
  - **Pattern:** each gun has a **fixed, learnable recoil pattern**. The first 5–8 shots climb with a gun-specific drift, then sway in a narrow band. Learning to pull against it is pure player skill.
- **Recoil control** (Handling) shrinks both layers by up to 55%. Controllers get light recoil smoothing (not removal), so both devices feel fair.
- The weapon overlay sprite also kicks back 2–6 px and the sprite's shoulder frame advances, so the body reacts too.

**Muzzle flash, light & particles**
- A 2-frame flash sprite with random rotation and scale, plus a **one-frame point light**. Because sprites have normal maps (§19), the flash lights the hero, nearby enemies and Library shelves for one frame. That one detail is a big part of why firing feels good in 2.5D.
- Smoke puff (0.6s), ejected casings with simple bounce physics (black powder guns eject wadding and smoke instead), a tracer every 3rd round (SMG/LMG), a heat shimmer on the Arc Repeater, and sparks or dust at the impact point.

**Screen shake** (trauma model: shake = trauma², decays ~1.5/s, capped)
| Gun class | Trauma per shot | Notes |
|---|---|---|
| Pistol / magic bolt | 0.05 | |
| SMG / Arc Repeater | 0.03 (stacks, capped at 0.25) | |
| Rifle / Carbine | 0.08 | |
| Shotgun / Blunderbuss | 0.18 | Plus 20 ms of camera FOV punch |
| Hand Cannon / Rail-Lance | 0.30 | Plus a low-frequency rumble |
ADS reduces shake by 50%. Global slider 0–100%, with an off switch (§18).

**Sound layering (per shot)**
1. **Mechanical:** trigger, hammer or bolt (close, dry).
2. **Body:** the transient "crack", with 4–6 round-robin samples and ±4% pitch variation.
3. **Low-end sweetener:** a sub thump for the *player's* gun only, so your gun always sounds strongest.
4. **Tail:** room reverb chosen by zone. The Library stacks are short and papery, the Burned Wing open and hollow, the Tree field a long outdoor slapback, and the maze tight and ringing.
5. **Low-ammo cue:** the last 3 rounds of a magazine add a rising "ping" so you feel the reload coming.
6. **Impact layer** by material: flesh thud (Orcs), metal clank (armor), smoke/water hiss (servants, which "are not bodies" `[B2 ch23]`), paper and wood (shelves).
Reload foley (mag-out, mag-in, chamber) is triggered by animation event tracks, so the sound is always in sync (§21.8).

**Hit-stop & impact**
- Guns use **target-only hit-stop** so fire rate never stutters: pistols/rifles freeze the target for 20–30 ms, shotguns 40 ms, and Hand Cannon/Rail-Lance 50 ms plus a 30 ms *global* hit-stop on kills.
- **Knockback & stagger** come from each gun's *Impact* stat versus the enemy's weight class: light enemies flinch from pistols, are pushed 1.5m by shotguns and are **pinned** by the Rail-Lance. Heavies only stagger from heavy guns or weak-spot hits. Directional hit-reaction frames (front/back) sell the hit.
- Gore follows the gore toggle (§2): with it off, wounds are stylized and servants burst into smoke. With it on, Orc hits are bloodier.

**Reload animation timing `[TUNING]`**
| Class | Tactical reload (rounds left) | Empty reload | Event timing (fraction of the animation) |
|---|---|---|---|
| Pistol | 1.1s | 1.4s | mag-out 0.15, **mag-in 0.55** (the reload counts from here), chamber 0.85 (empty only) |
| SMG | 1.6s | 2.0s | mag-out 0.2, mag-in 0.6, bolt 0.85 |
| Rifle / Carbine | 1.9s | 2.4s | mag-out 0.2, mag-in 0.6, bolt 0.85 |
| Pump shotgun | 0.45s per shell | +0.5s pump | Each shell is its own event, so you can fire to interrupt at any time |
| Flintlock / Arquebus / Hand Cannon | n/a | 2.2s / 2.8s / 3.2s | powder, ball, ram, prime: four events, each with a sound |
| Arc Repeater (heat) | **Vent** 1.2s | Overheat 2.0s | Vent starts automatically at 100% heat |
- **Active reload:** a sweet-spot window appears on the ammo bar. Pressing Reload inside it finishes instantly and grants **+10% damage for the next magazine**. Missing it adds 0.4s (a clear but fair risk). The window widens with Handling.
- **Dodge cancels a reload,** but progress is kept once the *mag-in* event has passed. Sprinting doesn't cancel reloads. Auto-reload on empty can be switched on or off.

**Responsiveness rules**
- Shots fire on press, with no wind-up (except the charge weapons, which show a charge ring). A press is buffered for 100 ms if you fire during a swap or a reload's final frames.
- Bullets are **hitscan** (instant raycasts against capsule hurtboxes, plus separate **weak-spot hurtboxes** per enemy). Magic, arrows and Hand Cannon balls are **projectiles** with travel time.
- Controller vibration per shot by class (§22.7). DualSense adaptive-trigger resistance can come later through the desktop SDL2 plugin.

### 4.12 Magic projectiles (every hero)
Each hero has a **magic projectile** as their always-available ranged weapon (no ammo, it spends the hero's resource). Every projectile has an **alt-fire** (Middle Mouse / Y while aiming), which is either a charged version or the hero's signature throw.

| Hero | Primary projectile (book basis) | Behavior | Cost `[TUNING]` | Alt-fire | Homing (soft lock) |
|---|---|---|---|---|---|
| **Christian** | **Ember of Isaiah**: a shard of the sword's flame flung forward `[B1 ch4]` | Medium speed. Size and damage grow with the **Concentration Flame** stage. Burns through enemy spell projectiles it touches | 12 Focus | **Hurled Rubble** (6 charges, refilled from rubble piles `[B1 ch1]`) | Low (turn rate 60°/s) |
| **Wayward Prince** | **Spell-Breaker Crescent** `[INVENTED]` (in the books the Father's Sword deflects and never throws an arc `[B1 ch26, ch36]`) | Wide, slow arc that **dispels** shields and buffs it passes through, and **turns aside** enemy bolts it meets (they break harmlessly, per §5.2) | 15 Focus | **Tavern Toss** (8 tankards and bottles that stun) | None, it's a skill shot |
| **Natalie** | **Thread of Blue Light** `[B2 ch11]` | **Slow and precise (1.2/s).** On a revealed binding or tether it **severs** it: it disarms, stops a link or chain, or breaks a projection's anchor. Hold to charge a single seeking thread (0.8s) | 14 Radiance per thread | **Palm Burst** (a charged blast that throws a target across the arena and disperses projections `[B2 ch12]`, 30 Radiance) | Low normally. High on a charged thread |
| **Edmund** | **Rivet Sparks** from his repair tools `[INVENTED]` | Short-range spray of sparks that also **repairs** barricades it hits | 10 Focus | Thrown wrench (bounces between 3 enemies) | None |
| **Bard-prophet** | **Lightning Down the Blade** `[B1 ch32]` | A fast bolt flicked off his sword that **chains** to 1 more enemy. During a speed burst it fires twice | 10 Focus | **Word of Heat**: a fire-line along the floor `[B1 ch32]` | None (skill shot) |
| **Aseel** | **Silver Orb Shot** `[B2 ch11]` | A seeking orb that strikes, **marks the wound** (shows HP and weak points) and returns to her hand | 14 Focus | Splitting Fist shockwave line `[B1 ch8]` | Medium (120°/s) |
| **Kayfa** | **Relay Beam** from a hand lamp `[B2 ch8]` | Continuous beam. Damage ramps the longer it stays on one target, and it reveals | 18 Focus/s | Drops a relay lamp the beam can bounce through | Sticky beam (holds on a target within 4°) |
| **Stone** | **Lamp of Absences glints** `[B2 ch23–24]` | Slow darts that **expose weak points** ("black lines") for 6s | 12 Focus | Blue lamp flare that reveals mimics in 12m | Medium |
| **Amara** | **Black Shard** throw `[B2 ch3, ch40]` | Silent, high-crit, no tracer. Marks the target for the whole party | 15 Focus | Smoke step (a short invisibility dash) `[INVENTED]` | Low |
| **Walter World-Bender** | **Fold Bolt** `[B2 ch13–14]` | On hit, folds the target 6m in the aimed direction (off ledges, into traps). Costs 1% HP per cast (his cut palm `[B2 ch27]`) | 15 Focus + 1% HP | Fold self (short teleport to the bolt's impact point) | None |

**Aim and lock-on for magic (both devices)**
- **Mouse:** projectiles fire along the crosshair ray. **Acquisition cone:** if a valid target's hurtbox is within 2° of the crosshair when you fire, the projectile curves toward it at the hero's turn rate above. This is a gameplay property of magic, not aim assist, so it's identical for every device.
- **Controller:** the same system with a 5° acquisition cone, plus the ranged aim assist in §22.6.
- **Hard lock-on (Tab / R3):** magic projectiles track the locked target fully, and the camera frames it. Natalie's charged thread seeks the locked target. This is the easy path, but hard-locked magic deals −10% damage, so aimed skill shots stay worth more.
- **Guns ignore hard lock** on mouse (raw aim only). On controller, pressing LT while hard-locked snaps the crosshair to the locked target's centre mass, never its weak spot (configurable, and off on Legend difficulty).
- **Legend difficulty** halves all magic turn rates.

---

## 5. Heroes: Starter Roster

The three starters (**confirmed**: Christian, Wayward Prince, Natalie) are the core fellowship of the books. Each has a different "verb" so they *play* differently, not just hit for different numbers. **Christian** is the anchor (warrior), **Wayward Prince** is the duelist (agile, parry-and-reflect), and **Natalie** is the caster (mage/control).

**Every hero has:** a base kit (3 combos, 2 abilities, 1 ultimate, a **magic projectile** with alt-fire (§4.12), 2 finishers), a signature weapon that is always equipped, a **3-branch skill tree** (§14.5), and access to the shared **Wardens' Arts** tree. Kits are drawn from what each character actually *does* in the books, with citations.

### 5.1 CHRISTIAN EHRLICHMAN: "The Witness" (Warrior / Anchor)
> A laborer from the Ontario monument works, branded with the Dominion sigil, who wields the **Sword of Isaiah** `[B1 ch1, ch4]`.

| Stat | Value `[TUNING]` |
|---|---|
| Health | 150 |
| Move speed | 5.0 m/s |
| Signature weapon | **Sword of Isaiah**: a summoned blade wreathed in flame that "feeds upon hostile magic" and "answers a deliberate summons, not panic" `[B1 ch4]` |
| Ranged (magic) | **Ember of Isaiah**: flame shards from the sword that grow with his flame stage (§4.12). Alt-fire: **Hurled Rubble**, picking up stone and debris and throwing it (6 charges, refilled from rubble piles). This is laborer strength from hauling black stone `[B1 ch1]` |
| Difficulty | ★☆☆ (easy) |
| Unique verb | **Concentration Flame:** the sword's flame *lengthens* (more reach and damage) with each unbroken combo and *shortens* when he's hit. That's straight from the book: "the sword's flame shortened whenever Christian's concentration broke" `[B1 ch11]`. 5 flame stages. |

| Kit slot | Ability | Effect | Cost / CD |
|---|---|---|---|
| Combo | *Monument Haul* (L-L-H) | Shoulder-check that stuns shielded Orcs 1.5s | n/a |
| Combo | *Summon Strike* (H, release on time) | Dismisses the blade and re-summons it mid-swing for a 200% surprise hit. Timing-based. The sword "answers a deliberate summons, not panic" `[B1 ch4]`: the re-summon **fails** if Christian was hit in the last 0.5s or is below 25% HP | n/a |
| Combo | *Hold the Rope* (H-H) | Overhead slam with a knockdown that enables a finisher | n/a |
| Ability 1 | **Devour the Spell** | 3s stance: the sword *absorbs* incoming hostile magic (cultist spheres, fire) and converts it to +1 flame stage per spell. It "feeds upon hostile magic in the room, which means using it among friends requires care" `[B1 ch4]`, so it also **eats nearby friendly casts** (Natalie's threads, companion buffs) within 4m | 30 Focus |
| Ability 2 | **Anchor the Path** | Plants a Storm-anchor. Re-cast within 20s to snap back to it, leaving a fire trail. Based on his "unusual power to anchor a path between worlds" `[B1 ch5]` | 35 Focus |
| Ultimate | **Hold the Narrow Passage** | 10s: max flame, 360° cleaves, every enemy projectile within 6m is consumed. "Christian's Sword of Isaiah held the narrow passage" `[B1 ch6]`. (Renamed from "Raise the Light". The Christian + Natalie Duo Strike is now a separate Reveal + Conceal combo, §7) | Perfect meter |
| Passive | **Shared Bread** | Health pickups also heal companions for 30%. Each time you share, +5 Valor Meter. This is the book's motif of dividing bread `[B1 ch13]` | n/a |

**Skill tree branches:** **Flame of Isaiah** (offense: flame stages, burn, spell-absorb), **The Anchor** (mobility: double anchors, Storm-step dodges), **The Witness** (endurance: stamina, the "Charcoal Lines" passive that writes a mark on the floor buffing defense when he stands still, and a once-per-run **last stand**, "Surrender to God, not to the demon" `[B1 ch4]` `[FAITH RULE: FINAL, §23]`: on lethal damage he makes one final full-power lunge, then goes down. It is **not a revive**. In the book this is a dream in which he is struck down, and the surrender is letting go of "the demand to know whether sacrifice would be remembered").

### 5.2 WAYWARD PRINCE: "The Prodigal Prince" (Duelist / Parry / Showman)
> A medieval prince in a blue-and-red coat, exiled by his father, grieving his daughter Ruth. He jokes "when the truth gets near him" `[B1 ch4]` and wields his **Father's Sword**.

| Stat | Value `[TUNING]` |
|---|---|
| Health | 120 |
| Move speed | 6.0 m/s |
| Signature weapon | **The Father's Sword**: can "break a spell" and deflect dark magic, at a cost of numbness `[B1 ch26, ch36]`. In the climax it "held one remembered road stable" `[B2 ch40]` |
| Ranged (magic) | **Spell-Breaker Crescent** `[INVENTED]` (the sword deflects in the books and never throws an arc): an arc of light that dispels shields and buffs and **turns aside** enemy bolts it meets (§4.12). Alt-fire: **Tavern Toss**, hurling tankards and bottles (8 ammo) that stun light enemies. Comic and in character `[B1 ch4–5]` `[INVENTED]`. Keep it light and avoid a drunk-gag loop |
| Difficulty | ★★☆ (medium) |
| Unique verb | **Turn Aside or Send Back.** A perfect parry against magic offers **a choice** `[B1 ch26, ch36]`:<br/>• **Turn Aside (mercy, the default):** aim the deflection into terrain or empty space. It fills **Mercy**, protects allies in the cone and gives Valor. "He angled the blade upward so the force broke against an empty office facade instead of returning into the caster or the crowd" `[B1 ch26]`.<br/>• **Send Back (wrath, hold the parry input):** the spell returns to the caster and fills **Wrath**, but it costs the numbness: −20% attack speed for 1s and 5% HP ("Numbness traveled from the sword's hilt to his elbow, and the old scar beneath his sleeve opened" `[B1 ch36]`).<br/>A **Grief** bar fills when he or his companions take damage. He spends it as Wrath (huge damage) or Mercy (shield and heal). He becomes **Consumed** after **5s at maximum Wrath**, or by choosing **Send Back three times within 10s**. Consumed is **self-defeating**: his returned spells can splash companions, Valor gain stops and companions lose morale (−15% damage) until he chooses Mercy. **Mercy is the stronger long-run build** `[B1 ch7]` |

| Kit slot | Ability | Effect | Cost / CD |
|---|---|---|---|
| Combo | *Lightning Fencer* (L-L-L-L) | Fast 4-hit thrust string with high crit | n/a |
| Combo | *Royal Riposte* (parry → L) | Guaranteed crit after a perfect parry. Variant **Disarm** (parry → hold Interact): "caught the stranger's sword arm" `[B1 ch36]`, disarms and fills Mercy | n/a |
| Combo | *Jousting Lunge* (sprint + H) | 8m lunge through light enemies | n/a |
| Ability 1 | **A Jest for the Occasion** | Taunt: enemies in 10m target him for 4s, and each hit he dodges or parries during it grants +10 Valor (the in-run currency). Voice lines are rotating jokes (`content/writing/barks.json`, `taunt_jokes`) | 25 Focus |
| Ability 2 | **Break the Spell** | Sword strike that dispels buffs, ritual circles, and shields in a 5m cone. Costs 5% HP (the numbness and reopened scar) | 35 Focus |
| Ultimate | **The Remembered Road** | Plants the Father's Sword. For 8s a line of light forms that enemies cannot cross, teleport or fold across, and the Scourge cannot burn. It "held one remembered road stable" `[B2 ch40]` | Perfect meter |
| Passive | **Courtesy of the Showman** | Every 5 kills without being hit adds +1% Valor gain for the round (stacks to 15%) | n/a |

**Skill tree branches:** **The Duelist** (blade speed, parry windows, riposte chains), **The Jester** (taunts, Valor generation, companion morale), **The Father's Sword** (Turn Aside and Send Back upgrades, the Road, and a capstone choice: *"Lowered Blade"* (mercy) or *"The Blow That Was Struck"* (wrath). No option is named after his damnation vision `[B1 ch7]`).

### 5.3 NATALIE GABLER: "The Reader" (Mage-Swordswoman / Precision Control / Concealment)
> A New York book-pulp factory worker who rescues forbidden pages. Blue light answers her and books light up at her touch `[B1 ch4]`. In Book 2 she casts **sparingly and decisively**: a sheet of force, a palm blast, flung fire, a thread of blue light `[B2 ch4, ch11, ch12, ch23, ch40]`. She carries a **sword** `[B2 ch17, ch23, ch25]`, aims "not at the sailor's body but at the line joining hand and darkness" `[B2 ch4]`, and pays for her power in pain `[B2 ch12]`. She carries the **portable Lothen** `[B1 ch1]`.

| Stat | Value `[TUNING]` |
|---|---|
| Health | 105 (up from 95, to make up for fewer free shots) |
| Move speed | 5.2 m/s |
| Signature weapons | **Blue Light** (hand magic: rare, heavy casts), a **short sword** `[B2 ch17, ch25]`, and the **portable Lothen** at her belt |
| Ranged (magic) | **Thread of Blue Light** `[B2 ch11]`: a slow (1.2/s), precise bolt. On a **revealed binding or tether** it **severs** it (§4.12). Hold to charge a single seeking thread. Alt-fire: **Palm Burst** |
| Difficulty | ★★★ (hard) |
| Unique verb | **Radiance, Overload & the Price.** Her resource is **Radiance** (max 150). It charges from sword hits, perfect dodges and slowly over time, and her casts are expensive. Casting above 100 **overloads** the spell (+50% power) but costs 5% HP, which reflects the books' warning that power reveals character: "learn what your gift does when you are afraid, angry, praised" `[B1 ch4]`. An overloaded spell cast at a Ship-wrecked Soul projection can be **turned back** on her `[B2 ch39]`. Her signature target is the **binding, not the body**: sword or thread through an exposed binding is how she kills servants |

| Kit slot | Ability | Effect | Cost |
|---|---|---|---|
| Combo | *Reader's Edge* (L-L-L) | Short-sword string: quick, plain and economical | n/a |
| Combo | **Strike the Line** (finisher on an exposed binding) | Drives the sword "through the binding the lamp exposed" `[B2 ch25]`. Executes a servant whose binding is revealed, or deals heavy damage to anything else bound | n/a |
| Combo | *Sheet of Force* (L-L-H, a heavy cast) | Wide force wave that slams enemies into walls (wall impact = stun) `[B2 ch12]`. Winged enemies "learn her height": a third repeat on the same flock gets dodged `[B2 ch12]` | 35 Radiance |
| Combo | *Palm Burst* (ranged H, charge) | Point-blank blast that throws a target across the arena. It **disperses** projections rather than killing them `[B2 ch12]` | 30 Radiance |
| Ability 1 | **Lothen Circle** | A pale circle (6m, about the books' "twenty feet," `[B1 ch11]`, 6s). Enemies inside lose track of allies, nearby listening charms bend away, and their spells fizzle. Bindings inside the circle are **revealed**. Near the end the crystal gives its click and "thin warning shriek" `[B1 ch1, ch11]` | 40 Radiance |
| Ability 2 | **Fire in the Hand** | A cone of fire with Burn. Enemies of hide or wings burn from the inside `[B2 ch12, ch23]`. **Self-burn:** used within 3m of hide/wing enemies, she takes a 4% HP burn ("the fire ran down into her hand. She screamed and held on" `[B2 ch12]`) | 30 Radiance |
| Ultimate | **Until My Dying Breath** | Natalie's Library declaration `[B1 ch7]` is a **rally**, not a reveal. The declaration "did not... illuminate a providential path," but it "gave her companions a renewed sense of purpose." For 10s allies get +30% damage and immunity to fear, charm and "voice" debuffs (sermons, bells, Echo barks), and downed companions revive instantly | Perfect meter |
| Passive | **The Shifting Language** | Natalie can "hear the shifting language of Barbelo's books" `[B1 ch5]`. Glowing words reveal the location of Map Secret steps, hidden doors and the next spawn gate | n/a |

**Skill tree branches:**
- **Radiance:** force and fire, Overload, and a lower self-burn.
- **The Lothen:** concealment, longer circles, decoy reflections "divided into two false reflections" `[B1 ch8]`, and a wider binding reveal.
- **The Reader:** support. **"Hears the Meter Fail"**: a falsified line makes her light "stutter" `[B1 ch4]`, so after an Echo speaks its subtitle glitches for her and she gets a faster, wider tell (no X-ray). Also a longer Strike the Line window, and a buff aura from reciting a memorized line, "we will become the pages" `[B1 ch1]`.

### 5.4 Starter balance philosophy
| | Christian | Wayward Prince | Natalie |
|---|---|---|---|
| Survivability | High | Medium (Mercy) | Low (Lothen concealment) |
| Single-target | Medium | Very High | Medium |
| Crowd control | Medium | Low | High (burst, not constant) |
| Mobility | Medium (anchor) | High | Medium |
| Skill floor | Low | Medium | High |
| Best role | Hold chokepoints, eat cultist magic | Duel elites, turn aside (or send back) casters' spells, farm Valor | Sever bindings, control waves with rare heavy casts |

---

## 6. Heroes: Unlockable Roster

Every unlock has two parts. First, a **hard gate** on Warden Rank, the account-wide player level (§14). Second, a short in-character **Recruitment Trial** that appears once you reach that rank. The trial gives mastery-minded players a path that feels earned rather than a grind.

| # | Hero (source) | Archetype | Unique verb | Rank gate → Recruitment Trial `[TUNING]` |
|---|---|---|---|---|
| 4 | **Edmund**, a former Magisterium priest turned mechanic `[B1 ch5, ch13]`. He is **not** "Edmund of the Eastern Line" (the medieval soldier who lost two fingers, `[B1 ch17]`), a different person who isn't playable | Wrench-and-maul bruiser / repair | **Repair & Repent:** repairs barricades 3× faster. His "list of names" passive adds +1% damage reduction per round survived without a barricade falling | Rank 7 → repair 30 barricade segments in one run |
| 5 | **Bard-prophet**, Protector of the realm and scholar of the Arcane Arts `[B1 Prologue, ch12, ch15, ch31–32]` | **Arcane swordsman**: sword plus heat, lightning and speed magic | **Words & Haste:** in the Library duel he "drew his sword" `[B1 ch31]`, "spoke a word of heat" (a floor fire-line), "sent lightning down his blade" and wore "a hidden plate over his heart" `[B1 ch32]`. His kit is a sword with spoken **Words** (Heat line, Lightning-on-Blade, a Plate ward) plus **"superhuman speed"** bursts `[B1 ch12, ch15]`. Ultimate **Speaks the Library's Name**: in the Library, "shelves shifted like ranks closing around a breach" and catalog chains bind **two** enemies `[B1 ch32]`. Elsewhere it's a high-speed storm of lightning cuts. The lute is a non-combat emote only `[B1 Prologue, ch6]` | Rank 10 → reach round 15 in the Library of Barbelo on Vigil difficulty |
| 6 | **Aseel**, Steward of the Eternal City ("The third is your steward" `[B2 ch15]`). The wardens are her guards `[B1 ch8]` `[B2 ch2, ch8, ch11, ch40]` | Short sword + purple crystal cross + silver orb, defender / earth control | **Splitting Fist:** a ground slam that opens a fissure Orcs fall into `[B1 ch8]`. Her **Silver Orb** measures "torn skin" (shows enemy HP and weak points) `[B2 ch11]`. Her old orb was already broken in `[B1 ch8]`. Skin idea: the pointless blade of her last stand `[B2 ch40]` | Rank 16 → **"Aseel's Last Stand"** challenge: hold a basalt ledge against an 11-sword Orc line (a set piece inspired by `[B2 ch40]`, not a story beat) |
| 7 | **Kayfa**, engineer of the Great Lothen `[B2 ch2, ch8]` | Lamp-engineer / deployables | **Relay Wards:** deploys up to 3 lamps (turret-like wards that slow and reveal). His ninety-heartbeat **Fold** is a timed portal between two points `[B2 ch8]` | Rank 20 → light all Lothen Lamps on one map in one run |
| 8 | **Stone**, the old storyteller with the blue lamp `[B2 ch24–25]` | Revealer / support swordsman | **Lamp of Absences:** his lamp shows "absences wearing the expectation of matter". It exposes weak points ("black lines") that his sword cuts for massive damage `[B2 ch23–24]` | Rank 22 → kill 200 enemies through revealed weak points |
| 9 | **Amara**, a relief volunteer "who counted exits" and carries a black shard `[B2 ch3, ch40]` | Infiltrator / crit assassin `[INVENTED]` | **Count the Exits:** stealth after a perfect dodge, and backstabs execute non-elites. Her **Black Shard** marks a target for the whole party | Rank 28 → 100 backstab kills plus round 20 on any map |
| 10 | **Walter World-Bender**: the **adult** Walter `[B2 ch38]` (he is twelve in 1992 `[B2 ch14]`; only the adult is playable) `[B2 ch13–14, ch39]` | Space-bender / high-risk caster | **Fold the Thresholds:** folds space to teleport himself or *enemies*. His **Stone Dagger** cuts relations (breaks chains and bindings) but "a matching line opened across his palm," so every cut costs HP `[B2 ch27]`. His UI, barks and trial **never call him a weapon** ("no one names Walter as a weapon" `[B2 ch22]`) | Rank 30 → complete all three Barbelo Map Secrets, then **ask** him: in the hub's Cage Fourteen vignette, set the lock wheel to **PERSON**, not WEAPON `[B2 ch15]` |

**Candidates for later:** Saira (an Eternal City guard who wields a spell-eating bell `[B2 ch5]`), Dale Shannias and Simon of the Fellowship of Friends (Simon's clocks keep the intervals `[B2 ch22]`), and Duchess Katherine (her arc in *Katherine's Wager* `[B2 ch29]`).

**Deliberately *not* playable:** Ruth (a child, and the books' moral center about not making a child a weapon `[B1 ch7, ch12]`), the Teacher, the apostles, Saint Michael, and Peter (a possessed boy-victim). See §23.

---

## 7. AI Companions

You can bring **up to 2 AI companions** chosen from your unlocked heroes. The first slot opens at Warden Rank 2 and the second at Rank 12.

- **Companions use a simplified version of the hero's kit:** light/heavy combos and one ability, with no ultimate. Their level equals their own Hero Mastery. They wear their own equipped gear.
- **Commands (radial):** *Follow*, *Hold Position*, *Focus Target*, *Defend Barricade*, *Regroup*.
- **Down & revive:** a companion at 0 HP is **downed** for 30s, and you revive them by holding Interact (E / X·□) for 3s. If they bleed out, they return next round at 50% HP.
- **Reward balance:** each companion means −10% XP and Silver and +10% enemy count. Playing solo earns a **"Lone Vigil"** bonus of +25% XP/Silver. `[TUNING]`
- **Duo Strikes:** when you and a companion hit the same staggered target within 1s, you trigger a pair-specific cinematic attack. All of these come from the books:
  - Christian + Natalie: **"Raise Their Lights"**, a **Reveal + Conceal** combo. "The lights did not merge into a new weapon. Together they disclosed writing cut into the wall" `[B1 ch11]`, and "the sword disclosed obstacles; the Lothen hid the travelers from hostile perception" `[B1 ch8]`. For 6s the party is hidden from hostile perception (enemies lose aggro), and hidden routes, Map Secret glyphs and weak points are revealed in a line. Revealed weak points take bonus damage from *normal* attacks. No damage beam.
  - Wayward + Bard-prophet: **"Stand by My Chronology"**: a banter-timed double strike `[B1 ch7]`.
  - Aseel + Kayfa: **"The Eastern Lamp"**: the orb and lamp link and pull enemies in, a tether attack `[B2 ch40]`.
  - Natalie + Aseel: **"Strike the Bindings"**: severs all servant bindings in an area `[B2 ch23]`.
- **Companion AI priority:** self-preserve (dodge red telegraphs) → obey command → protect the player → priority targets (cultist casters, Orc archers, couriers) → nearest enemy.
- **Mimic "Echoes":** during Echo special rounds, a fake copy of a companion can appear, using "his breathlessness, his slight rasp" `[B2 ch10]`. Magic can't expose it ("Can magic identify a lie?" "Not reliably" `[B1 ch4]`). Detection is **behavioral and shadow-based** for every hero. Echoes bark **imperatives** ("Come here now," "Hurry"), while real companions use the command radial and never order you. Under any light source an Echo's **shadow points the wrong way**: "It had only borrowed theirs" `[B2 ch10]`. Natalie's Reader branch gives her a faster, wider tell (§5.3). Refusing an Echo (not following it) earns Valor.

---
## 8. Enemies & Round Scaling

### 8.1 Enemy factions (from the books)
| Faction | Book basis | Role in horde mode |
|---|---|---|
| **The Orc Brethren** | Caiaphas calls the Orcs "the brethren"; their "numbers are endless and there are more and more arriving" `[B1 ch14]`. Their armor carries "no common history," mixing Dominion plate with medieval mail `[B2 ch40]`. Their presence in Barbelo is `[INVENTED]` (§2.1) | **Kept by design.** The Eighth King's war-host in Barbelo's eternal war, and a backbone faction on every map. In the Library they share each round with the Soul's Servants |
| **The Soul's Servants** | Hooded smoke-servants, masked, winged, iron-masked and white-shelled servants, plus skeletons, hounds and spiders. They **answer the Ship-wrecked Soul**, who leads them in the Library duel `[B1 ch32]`. Aseel says they are "not bodies. Strike the bindings" `[B2 ch23]`. **They're the Library's native attackers in the books** `[B1 ch12, ch31–32]` `[B2 ch12]` | Specialists and elites everywhere. In the Library, a **full parallel enemy set** (the Soul's Servants in the Library: Hooded Servants, Hook-Blades, Shadow-Chain Binders, Bead-Throwers, Masked and Winged Servants). They have **bindings** (weak points) that light can reveal |
| **The Cultists** | Followers of the Dreadful King who cast dark force and fire, and build ritual circles `[B1 ch24–26, ch36–37]` | Casters and ritualists |
| **The Magisterium / Dominion** | Veiled officers, red-uniformed couriers, and machines flown by veiled pilots `[B1 ch1]` `[B2 ch11, ch16]` | Ranged support, sappers, and air hazards |
| **Creatures of Paimon's court** | Ghouls, spiders "armored against touch," pale courtiers, and a tall vampire `[B1 ch9]` | Special-round enemies |
| **Paimon's manifestations** | Ship-wrecked Soul (his projection), wraiths, and the Scourge `[B2 ch27, ch39–40]` | Mini-bosses and bosses |

### 8.2 Enemy roster
| Enemy | Book basis | Role | HP (R1) | Dmg | Notes `[TUNING]` |
|---|---|---|---|---|---|
| **Orc Grunt** | `[B1 ch14]` `[B2 ch40]` | Fodder melee | 40 | 8 | Mismatched armor (sprite variants) |
| **Orc Shieldbearer** | `[INVENTED]` (Orc line with swords and spears `[B2 ch40]`) | Front-line blocker | 70 | 8 | Frontal block. Needs a heavy, a bash, or a flank |
| **Orc Spearman** | `[B2 ch40]` "three spears" | Reach, anti-dodge | 55 | 12 | Brace stance punishes charges |
| **Orc Archer (black-shafted arrows)** | "black-shafted arrow" shattered Aseel's orb `[B2 ch40]` | Ranged | 35 | 10 | Volleys. Targets objects people are guarding: lamps and deployables |
| **Orc Banner-Dragger** | "dragged a banner burned clean of every symbol" `[B2 ch40]` | Aura debuffer | 90 | 6 | **Cleanse aura:** strips players' buffs nearby, like the banner burned clean. Kill priority |
| **Cultist Invoker** | Fire incantations and spheres of dark force `[B1 ch26, ch36–37]` | Caster | 45 | 18 (AoE) | Projectiles can be parried (the Wayward Prince chooses Turn Aside or Send Back, §5.2) and absorbed by Christian |
| **Cultist Ritualist** | Altar from barriers and a stolen church door `[B1 ch26]` | Objective threat | 60 | n/a | Builds a ritual circle in 12s. If it completes, an elite spawns. Interrupt it or use *Break the Spell* |
| **Masked Servant (animal mask)** | "Eight masked figures... terrible animal masks" `[B1 ch12]` | Flanker / assassin | 60 | 20 | Spawns behind the player. Stealth shimmer |
| **Winged Servant** | Bronze plates, wings of stitched hide and Magisterium banners, hooked bell-lances `[B2 ch12]` | Aerial diver | 50 | 15 | Hook lock on your blade. Burns from within when hit by fire |
| **Gray Hound** | "mouths opened along their backs" `[B2 ch23]` | Fast runner | 30 | 10 | Packs of 4–6, the "Hellhound round" equivalent |
| **Skeleton (oversized weapon)** | "weapons too heavy for their narrow arms" `[B2 ch23]` | Slow heavy-hitter | 50 | 25 | Long telegraphs. The binding at the throat is a weak point `[B2 ch25]` |
| **Axe-Creature** | Forest axe-creatures `[B2 ch23]` | Berserker | 110 | 22 | Frenzy below 50% HP |
| **Giant Spider (finger-legs)** | "legs jointed in human fingers," dropping through portrait eyes `[B2 ch27]` | Ambusher | 80 | 14 | Drops from ceilings. Webs slow |
| **Borrowed Courier** | A corpse in Magisterium red with blank warrants and black oil that "ignited without flame" `[B2 ch11]` | Sapper | 70 | 30 (fire) | Walks toward barricades and lamps, then splashes flameless-fire oil |
| **Iron-Masked Servant** | Crawls along rigging, breaks through walls `[B2 ch33–35]` | Wall-climber / bruiser | 150 | 20 | Ignores barricades by climbing |
| **White-Shelled Servant** | "The people sleeping within their masks opened their eyes" `[B2 ch31]` | Armored elite | 220 | 18 | Shell armor. **Freeing** them with a light-finisher (non-lethal) grants double Valor and a "Mercy" counter for challenges |
| **Magisterium Veiled Officer** | Hellfire sermons over loudspeakers `[B1 ch1, ch13]` | Debuffer | 90 | 10 | His sermon aura drains the Valor Meter. Interrupt it |
| **Wraith (standard-bearer)** | "smoke caught inside ceremonial armor"; "raised a standard" `[B2 ch27, ch35]` | Elite / mini-boss | 600 | 30 | Armor joints hold no body. Revealed joints take 3× damage |
| **Echo** | Voices copying loved ones `[B2 ch10]` | Deceiver | 1 hit | n/a | Mimics a companion's voice and lures you toward ambushes. Tells: commands you, and its shadow points the wrong way (§7) |
| **Hooded Servant** (Library grunt) | "No human face beneath it, only smoke" `[B1 ch31–32]` | Fodder melee (the Soul's Servants) | 40 | 8 | When one dies, its **empty robe pours smoke into nearby servants**, making them taller (+20% HP/damage) unless you **shred the robe** (one extra hit or a heavy). Kill cleanly or you feed the wave |
| **Hook-Blade Elite** | A blade "shaped to catch and break another blade" whose runes "pulled at the wards" `[B1 ch31–32]` | Guard-breaker / objective threat | 160 | 22 | Its hook **breaks guard**. It goes for record objects (reading tables, codex lectern) rather than the player: "kill the witness if possible, corrupt the record if not" |
| **Shadow-Chain Binder** | "A chain of shadow around his casting arm" that "tightened each time he resisted" `[B1 ch32]` | Caster-silencer | 70 | 6 | Chains a target and **silences** casts (a Natalie counter). Struggling tightens it. Escape by moving **toward** the binder, as Bard-prophet did |
| **Bead-Thrower** | "Each bead opened into an eye that showed a different false future" `[B1 ch32]` | Deceiver / area denial | 50 | 4 | Scatters beads that project fake hazards or fake allies. **Stomp** them (heavy) to clear them, or ignore them, since they're lies |

### 8.3 Round scaling formulas `[TUNING]`
```
TotalEnemies(r)   = floor(10 + 5r + 0.12 r²)               // r1 = 15, r10 = 72, r20 = 158
MaxAlive(r)       = min(14 + 2r, 40)                       // sprite & AI budget cap
EnemyHP(r)        = BaseHP × (1 + 0.12 (r−1))         for r ≤ 10
                  = EnemyHP(10) × 1.07^(r−10)          for r > 10
EnemyDamage(r)    = BaseDmg × min(1 + 0.05 (r−1), 3.0)
SpawnInterval(r)  = max(2.0 − 0.06r, 0.4) s
EliteChance(r)    = min(0.02r, 0.35)                       // eligible wave slots become elites
```
**Composition by round band** (the Library row notes show its parallel Soul's Servants set):
| Rounds | Typical composition |
|---|---|
| 1–3 | Grunts only, then spearmen. **Library:** Hooded Servants and Orc Grunts in parallel |
| 4–6 | + Archers, shieldbearers, cultist invokers. **Library:** + Bead-Throwers, Masked Servants |
| 7–9 | + Masked servants, hounds, couriers. **Library:** + Hook-Blade elites, Shadow-Chain Binders, Winged Servants |
| 10–14 | + Winged servants, skeletons, banner-draggers, ritualists |
| 15–19 | + Iron-masked, axe-creatures, spiders, veiled officers |
| 20+ | + White-shelled and wraith elites. 25% of slots are elites |

**Library faction split `[TUNING]`:** each Library round's enemy budget is split about 50/50 between **the Soul's Servants** (spawning from the stacks and the shadows between shelves) and the **Orc warbands** (pouring in through the burned wing and sky-machine breaches). Waves alternate the lead faction. The two factions never fight each other: the Orcs are the Eighth King's brethren, and the Soul's Servants answer the Ship-wrecked Soul, the King's own guise (Appendix B).

**Caiaphas's "sequence" rule (lore-flavored pacing):** in Book 2, Caiaphas quietly amends an order so that servants "would be sent in sequence, not together" `[B2 ch30, ch35]`. Our spawn director does the same for heavy elites. Two heavy elites never spawn within 6s of each other, which keeps difficulty spikes readable. A hidden collectible strip of Caiaphas's names unlocks a codex entry (§17).

---

## 9. Special Rounds & Bosses

Every 5th round is a **Special Round**. Every 10th is a **Boss Round**, after which the Bronze Door relation opens for extraction.

### 9.1 Special rounds (rotate per map)
| Special | Book basis | What happens | Reward |
|---|---|---|---|
| **Hound Night** | Gray hounds `[B2 ch23]` | 24+ fast hounds only, with fog | Free Lothen Lamp refill |
| **Wings over the Ravine** | Winged servants `[B2 ch12]` | Aerial divers and hooked lances | Orc Great-Bow drop guaranteed |
| **The Cultist Rite** | London ritual circles `[B1 ch26, ch37]` | 3 ritual circles build at once. Each completed one spawns a wraith. **Douse a circle**, as Ellis's crew did with hoses `[B1 ch26]`: pick up a water pail at a barrel or hose point (it's carried and replaces your weapon until used or dropped), then **hold Interact (E / X·□) at the circle while carrying water**. This is a non-combat interrupt | 1,000 Valor per circle broken |
| **Sky Machines** | "machines of impossible design crossed a many-colored sky" `[B1 ch6]`; veiled pilots `[B2 ch16]` | Bombing runs paint red zones on the ground | Salvage parts (Battle-Dust) |
| **Echo Night** | The echo in the cave `[B2 ch10]` | Echoes mimic companions with commanding barks and wrong-way shadows, and the fake one opens doors for ambushes | Bonus Valor for each Echo **refused** |
| **The Tree's Slumber** | The Magical Tree's sleep `[B1 ch6]` | Stamina regen is halved under a sleep aura. Collect 3 **song notes** dropped by elites to wake: the prayer-song that broke the slumber `[B1 ch6]` | Full heal and revive |
| **The Banquet** | Ship-wrecked Soul's feast `[B1 ch8]` | Food tables appear. Eating heals but plants a "familiarity" debuff that lets a projection of Ship-wrecked Soul track you | Risk/reward Valor ×2 |

### 9.2 Bosses
| Boss | Book basis | Arena | Mechanics `[TUNING]` |
|---|---|---|---|
| **The Masked Eight** | Eight figures in "terrible animal masks of corrupted creatures" ambush Bard-prophet in the Library's open stacks, "approach[ing] from both sides" with "a method, a strategy" `[B1 ch12]` | Library: **the Open Stacks & Grand Bookshelf** | 8 assassins with shared HP (8 × 400) and **pincer AI** (they always split to both flanks). Each mask has a role. The books name no species, so all eight are game-defined `[INVENTED]`: **hare** (fast, light hits), **bull** (guard, heavy), plus six masks invented for the game: **owl** (ranged), **wolf** (fast flanker), **ram** (guard, charge), **serpent** (ranged), **raven** (fast ranged), **boar** (heaviest hitter). Killing one empowers the rest, so spread your damage. **At 50% shared HP a sky-machine crashes** into the stacks, the grand bookshelf falls and the **Flight from the Flames** fire front starts mid-fight `[B1 ch12, ch15]` |
| **The Castle Wraith on the Throne of Bones** | "The wraith upon the far throne"; armor broken "because the wraith had placed no body inside the joint" `[B2 ch27]` | Tree & Castle | Phase 1: summons spiders and portrait chains. Phase 2: armor joints glow when revealed by light (Natalie, Stone, a Lothen Lamp, or a Pilgrim Spark), and only revealed joints take full damage. "Enter freely" taunt: a voice prompt tries to bait you into a trap circle |
| **The Storm Leviathan** (neutral titan event) | A serpent "the size of the Eiffel Tower" in the Storm `[B1 ch12]`. The chained leviathan wakes and obeys nobody: it "turned toward" Ship-wrecked Soul and gave him neither gratitude nor obedience `[B2 ch31]` | Pilgrim Road (Storm Shore) | **Not on Paimon's side.** It attacks the biggest concentration of *anything*, so players can bait it into enemy waves. Wave attacks sweep the shore. Its swallow attack takes a companion or the player into a short "belly" sub-arena (the "Journey of Jonah" moment `[B1 ch12]`), and you escape by dealing damage from inside |
| **Ship-wrecked Soul (Projection)** | A green-robed projection that "divided around" Aseel's sword `[B2 ch11]`; a "body assembled from the servants' shadows" `[B2 ch12]` | Any (rotating) | Immune to steel unless revealed by light. Splits into reflections in water pools. A knife strike leaves a "line of cold" bleed. **Apples** he offers heal you but mark you `[B1 ch8, ch12]` |
| **The Scourge** (apex) | Paimon's Hell-form: "a crowned skull," limbs "too numerous to agree upon a gait," wearing the flaming pool "as a body" `[B2 ch39–40]` | Apex event (Rank 45+, round 30+) | Cannot be killed, only **driven back into the pool** (lore: "held, not destroyed"). Lamp light reveals pale borders, the weak points. The Wayward Prince's Remembered Road blocks his charge. Driving him back three times "wins" the run |

---

## 10. Horde Mode Structure: Valor, Mid-Run Weapons, Firearm Arsenals, Upgrades, Lamps, Traps

### 10.1 Valor (in-run currency)
| Action | Valor `[TUNING]` |
|---|---|
| Hit | +10 |
| Kill (light / heavy / finisher) | +60 / +90 / +130 |
| Elite kill | +250 |
| Free a White-Shelled sleeper (non-lethal) | +400 |
| Barricade segment repaired | +20 (capped at 400 per round) |
| Ritual circle broken | +1,000 (special rounds only) |
| Round clear bonus | +100 × r |

Valor resets every run. It buys **doors, weapons, upgrades, lamps, and traps**.

### 10.2 Weapon slots (how mid-run weapons work)
- **Signature weapon** (always kept): the Sword of Isaiah, the Father's Sword, Blue Light, and so on. It can be tempered at the Font (§10.5).
- **Magic projectile** (always kept, §4.12).
- **Two Spoil slots:** carry up to 2 picked-up or bought weapons, in **any mix of melee Spoils and guns**. Buying a new one when full replaces the one in hand (CoD-style). A 3rd firearm-only slot comes from the Gunnery capstone (§10.10). Switching is covered in §4.10.
- **Hero affinity:** each hero has weapon-class affinities that give +15% damage and unique moves. Christian favors hammers and sledges, Wayward blades and lances, Natalie short blades and lamps, Aseel short swords, Edmund mauls and wrenches, and Bard-prophet swords. Gun affinities are listed in §10.9.
- **Spoil weapons are temporary** unless you **extract holding a Font-tempered Spoil**. That converts it into a persistent item with rolled affixes (§12), which bridges run play to the meta.
- **Enemy drops:** elites drop their weapon 25% of the time (an Orc cleaver, a winged servant's lance). Pick it up for free.

### 10.3 War-Spoil Racks (wall-buys)
> In-world rationale: Barbelo merges universes and its war never ends, so weapons from many worlds lie in the black dust "warm from distant battle" `[B1 ch6]`. Pilgrims chalk an outline beside each rack, as in the old directional prayers cut into the walls `[B1 ch11]`, so players see the weapon's silhouette before buying. `[INVENTED]` for the specific weapons.

| Weapon | Origin | Class | Buy | Refill / re-buy | Notes `[TUNING]` |
|---|---|---|---|---|---|
| Broken Axe Haft | Christian's improvised staff `[B2 ch24]` | Blunt staff | 250 | n/a | Starter spoil. Fast, weak |
| Monument Sledge | Dominion monument works `[B1 ch1]` | Heavy blunt | 600 | n/a | Guard-breaker |
| Orc Cleaver | Orc brethren | Heavy slash | 750 | n/a | Bleed |
| Pilgrim's Staff | Pilgrim road `[B2 ch10–11]` | Staff | 500 | n/a | Long reach, sweeps |
| Warden's Short Sword | Eternal City wardens `[B2 ch8]` | Light blade | 1,000 | n/a | Fast parry window |
| Hooked Bell-Lance | Winged servants `[B2 ch12]` | Polearm | 1,200 | n/a | Hook disarms shields. Bell stuns |
| Castle Halberd | Remembered Castle `[INVENTED]` | Polearm | 1,250 | n/a | 270° sweeps |
| Iron-Mask Maul | Iron-masked servants | Heavy blunt | 1,500 | n/a | Knockdowns |
| Kayfa's Silver Blade | Cut the servant-shadow's thread `[B2 ch7]` | Light blade | 1,750 | n/a | Bonus vs bindings and projections |
| Orc Great-Bow | "an Orc bow too large for a man" `[B2 ch35]` | Ranged | 1,250 | 400 (24 arrows) | Pierces |
| Throwing Knives (Courier's satchel) | `[INVENTED]` | Ranged | 750 | 250 (10) | Fast, low damage |
| Black Oil Flasks | Courier's flameless fire `[B2 ch11]` | Thrown | 900 | 300 (4) | Fire zone. Hurts you too |

### 10.4 The Paper-Bird Catalogue (mystery box)
> "Paper birds carried slips from distant desks, occasionally delivering a citation to the wrong century" `[B1 ch7]`.

- **Cost:** 950 Valor. A paper bird flies to the Catalogue Desk with a weapon from anywhere in Barbelo's merged worlds.
- **Odds `[TUNING]`:** Common spoils 55%, Rare spoils 30%, **Wonders** 12%, and **"Wrong Century"** 3%. A Wrong Century result delivers a useless legal decree "abolishing a nation that had never existed" `[B1 ch7]`, refunds 50%, and the Catalogue **relocates** to another desk on the map (like the teddy bear).
- **Wonder weapons** (only from the Catalogue or a Map Secret):
  | Wonder | Effect |
  |---|---|
  | **The Word of Heat** (a slip in Bard-prophet's hand) `[INVENTED]` | Draws a long fire-line on the floor that burns for 6s `[B1 ch32]` |
  | **Walter's Stone Dagger** (echo) | Cuts *relations*: teleports enemies 10m away. Each cut costs 2% HP |
  | **Kayfa's Eastern Lamp** | Placeable lamp whose flame "bent toward the black scar": reveals and slows |
  | **Catalog Chains** | Library chains that bind 6 enemies in place for 5s `[B1 ch32]` |
  | **Bard's Blue Cloth** `[INVENTED]` | The singed blue wool with a silver bird that Natalie finds in the burned wing `[B2 ch12]`, which later "caught fire" without being consumed `[B2 ch15]`. Revives you once, and blue flame traces hidden floor writing for 6s |

### 10.5 Storm-Tempering Font (Pack-a-Punch)
> From the Ritual of Fire and Water: "Fire must call to the lightning of the Storm; water must give that lightning a shore" `[B1 ch5]`.

The Font is a basin where fire and water meet at a crack opening onto the Storm of the Worlds. It sits behind a high-cost door on each map (in the Library: **Ember-Rain Hollow**, the deep burned wing where rain hisses on buried coals `[B2 ch12]`). Never in the Chamber of the Speaking Book (§23). **Hold Interact (E / X·□) to pay**, and the hero places the held weapon into it (a 5s animation during which you're exposed).

**The relight step (Tier III):** after you pay for Tier III, a **3s channel** starts at the Font. You can't attack, block or dodge, and **4 enemies spawn** around the Font as it starts (`[TUNING]`: drawn from the current round's pool, no elites before round 15). Taking damage doesn't break the channel. Releasing Interact or being downed cancels it with a full refund. When the channel completes, the Lothen-Lit inscription is applied.

| Tier | Cost | Effect `[TUNING]` | Visual |
|---|---|---|---|
| **I. Storm-Touched** | 5,000 | ×2 damage, +1 combo string, +50% reserve ammo, a Storm (lightning) proc | Weapon trails blue lightning |
| **II. Fire-and-Water Bound** | 10,000 | ×1.5 again, alternating fire/frost procs, a unique heavy finisher | Steam halo |
| **III. Lothen-Lit** | 15,000 + the **relight step** (3s vulnerable channel while 4 enemies spawn, see above) | Reveals bindings on hit, so attacks deal full damage to wraith joints and projections | Gold inner light |
| **Re-temper (reroll inscription)** | 2,500 | Random elemental inscription (Storm, Fire, Frost, Light) | n/a |

- **Signature weapons** can be tempered too, which is the core power curve for long runs.
- **Rank gate:** the Font unlocks at Warden Rank 4 so new players learn the basics first (§14.3).

### 10.6 Lothen Lamps (perks)
> "One portable lamp among a scattered family of devices once made by resistance magicians. Some shielded rooms, some confused spiritual sight, and larger forms were rumored to guard entire settlements" `[B1 ch8]`.

The lamps are wall-mounted resistance lamps you **relight** with Valor. You can hold 4 at once (5 at Rank 18). All are lost if you go down.

| Lamp | Cost | Effect `[TUNING]` | CoD analog |
|---|---|---|---|
| **Ward Lamp** | 2,500 | +60% max HP | Juggernog |
| **Veil Lamp** | 2,000 | Enemies lose track of you for 1s after each dodge | Stealth perk |
| **Haste Lamp** (Bard-prophet's speed) | 2,000 | +15% attack/move speed, faster lamp use | Speed Cola / Stamin-Up |
| **Waking-Song Lamp** | 1,500 | Self-revive once. A distant song pulls you up, echoing how the prayer-song woke the sleepers `[B1 ch6]` `[FAITH RULE: FINAL, §23]` | Quick Revive |
| **Shared-Bread Lamp** | 2,000 | Health drops +50%, and heals spread to companions | Support perk |
| **Eastern Lamp** (Kayfa's) | 3,000 | +10% Valor, traps cost 25% less | Economy perk |
| **Spark Lamp** | 2,500 | Every 30s your next hit reveals bindings (a Pilgrim Spark echo `[B2 ch7]`) | Elemental perk |

**The failing crystal:** lamps can **flicker** when a Magisterium Veiled Officer preaches nearby, so the perk goes offline until he's interrupted. This echoes the Lothen's failing light and "thin warning shriek" `[B1 ch1, ch11]`.

### 10.7 Pilgrim Sparks (consumable)
"A charge lent by the Great Lothen. It can reveal a false boundary... Three uses. Then it is ordinary glass" `[B2 ch7]`. Buy one for 1,000 Valor at a Pilgrim station, or bring one from your persistent belt. Each of its 3 charges either reveals all bindings and weak points in 15m for 8s or **seals** a spawn threshold for one round, the way the book-carved pillars sealed `[B2 ch12]`.

### 10.8 Barricades, traps & interactables
| Interactable | Cost | Book basis | Effect `[TUNING]` |
|---|---|---|---|
| Rubble barricades | Free (hold Interact to repair, E / X·□) | `[INVENTED]` | Slow enemy entry. Repairing earns Valor |
| **Black Oil channel** | 750 | Courier's flameless fire `[B2 ch11]` | 10s fire lane |
| **Catalog Chains** (Library) | 1,000 | `[B1 ch32]` | Binds **up to 3** enemies in a corridor for 4s (the book binds two) |
| **The Library Closes Ranks** (intact Library) | 1,250 | "Shelves shifted like ranks closing around a breach" `[B1 ch32]`. Bard-prophet *refused* to collapse the Library on his enemies and "asked the room only for shelter" | Shelves **seal a corridor for 8s**, splitting a wave. **No crush** |
| **Toppling Charred Shelves** (Burned Wing only) | 1,250 | Already-ruined shelves ending in "charred spears" `[B2 ch12]` | One-time topple that crushes (instakill on non-elites). Only already-burned shelves fall |
| **Silver Rain Channels** (Pilgrim Road) | 1,000 | Rain running "in silver channels" `[B2 ch12]` | Electrified water: Shock chain |
| **Blue Fire under the Sand** (Desert) | 1,000 | "a line of blue fire beneath the sand" `[B1 ch8]` | Vents erupt in sequence |
| **Barbelo machine wreck** (ballista) | 1,500 | Impossible machines `[B1 ch6]` `[INVENTED]` | Mounted bolt-thrower, 20 shots |
| **The Tree's Shield** | Free, 1× per round | "The tree spread a shield over them" `[B1 ch6]` | 6s sanctuary dome at the Tree. Enemies can't enter, but you get drowsy (−stamina regen) |
| **Shifting Architecture** | n/a | "The castle rearranged itself" `[B1 ch6]` | Between rounds, certain corridors re-route. Kept readable with glowing chalk arrows (Wayward's two-way arrows `[B1 ch6]`) |

### 10.9 Firearm Arsenals (deep-map wall-buys)
> In-world rationale: Barbelo "merges universes," so its eternal war is fought with weapons from many worlds and eras `[B1 ch2]`. Modern soldiers carry rifles (a soldier leaves his rifle outside a sanctuary `[B1 ch9]`; Dominion firearms are `[INVENTED]`), and "machines of impossible design" cross Barbelo's sky. One of them crashes into the Library itself `[B1 ch6, ch12]`. Firearms are **war-spoils from many worlds**: modern Dominion arms, black-powder guns from remembered kingdoms, and strange weapons torn from wrecked sky-machines. The specific guns are `[INVENTED]`.

**Placement rules**
- **Guns are only found deep in the map.** Arsenal racks sit behind each map's **later doors** (1,500 Valor or more) and never in the starting area or the first ring of doors. A run therefore opens with sword and spell, and guns are the reward for pushing the map open. That also keeps the CoD "where do I go next" pull.
- **Whole arsenals:** each map has one **Arsenal room** with 4 racks of a single family, plus one or two "forward" racks of a second family.
- **Not from the Catalogue or enemy drops.** The Paper-Bird Catalogue and elite drops never hand out guns, so the deep-door rule holds.
- **Can't bring a gun into a run.** Even a persistent tempered gun (below) must be re-bought from its rack.
- **Faith rules apply (§23):** no gun racks in the Chamber of the Speaking Book, the **Crown Chamber** or Ruth's Crypt, guns carry no cross imagery, and the Pilgrim Relay Station keeps its unarmed rule (its racks stay outside).
- **Enemies don't use guns.** The horde stays readable as a melee/bow/magic threat.

| Map | Arsenal room (door, cost) | Arsenal family | Forward rack(s) |
|---|---|---|---|
| **Library of Barbelo** | **The Sky-Machine Wreck** (2,500): the wreck's cargo of seized Dominion arms `[B1 ch12]` `[INVENTED]` | **Dominion Armory** | **The Open Stacks** (1,500): the **Arc Repeater**, a turret torn from an older wreck (the first gun most players find) |
| **Tree & Remembered Castle** | **The Blue Door** (1,500): the castle's remembered armory inside the shifting corridors, with the **Rail-Lance** rack | **Remembered Muster** | None. No gun racks in the Crown Chamber (§23) |
| **Pilgrim Road** | **The Book-Carved Pillars** (2,000 + Spark): a downed sky-machine beyond the pillars | **Sky-Wreck Cache** | **The Storm Shore** (2,500): a "Tide of Spoils" rack that rotates one gun from every family after each boss round |

**The guns `[TUNING]`**
| Gun | Arsenal | Class | Fire mode | Mag / reserve | Damage (weak-spot ×) | Buy / ammo | Feel & role | Hero affinity |
|---|---|---|---|---|---|---|---|---|
| **Dominion Service Pistol** | Dominion Armory | Pistol | Semi | 12 / 72 | 45 (×2.0) | 1,250 / 600 | Snappy, precise, the "learn to aim" gun | Wayward, Amara |
| **Ration-Guard SMG** | Dominion Armory | SMG | Auto 750 rpm | 30 / 180 | 22 (×1.6) | 2,000 / 1,000 | Hose for hound packs. High bloom | Amara |
| **Checkpoint Shotgun** | Dominion Armory | Shotgun | Pump | 6 / 36 | 8 × 18 (×1.5) | 2,250 / 1,100 | Big knockback, a chokepoint holder | Christian, Edmund |
| **Magisterium Carbine** (the sigil filed off) | Dominion Armory | Rifle | Semi / 3-burst | 20 / 120 | 70 (×2.2) | 2,500 / 1,250 | Mid-range workhorse with a learnable climb | Aseel |
| **Brace of Flintlocks** | Remembered Muster | Dual pistols | 2 shots | 2 / 24 | 140 each (×2.0) | 1,500 / 700 | Two huge shots, then a long theatrical reload | Wayward |
| **Wheel-lock Arquebus** | Remembered Muster | Long gun | Single | 1 / 20 | 260 (×3.0) | 2,000 / 900 | Weak-spot hunter, slow and deadly | Stone, Bard-prophet |
| **Blunderbuss** | Remembered Muster | Shotgun | Single | 1 / 18 | 12 × 22 (×1.4) | 2,250 / 1,000 | Wide cone, knockdown | Edmund |
| **Castle Hand Cannon** | Remembered Muster | Heavy | Single, splash | 1 / 12 | 400 + splash 150 | 3,000 / 1,500 | Shoulder-fired. Clears a corridor | Christian |
| **Arc Repeater** | Sky-Wreck Cache | Energy auto | Auto with heat | Heat 100% / unlimited (refill restores the cooling cell) | 26 + Shock chain (×1.6) | 2,000 / 800 | Never reloads, only vents. Active vent | Natalie, Kayfa |
| **Rail-Lance** | Sky-Wreck Cache | Charge sniper | Charge 0.6s | 4 / 24 | 380, pierces (×2.5) | 3,000 / 1,400 | Pins enemies to walls | Walter, Stone |
| **Wreck-Gun** | Sky-Wreck Cache | LMG | Spin-up 0.4s | 75 / 225 | 30 (×1.5) | 3,500 / 1,750 | Torn from a machine mount. Slow, heavy, glorious | Christian, Edmund |

- **Ammo:** buy ammo at the gun's rack for the listed price (half the rack price, roughly). Elites have a 3% chance to drop a **Quartermaster's Crate** that refills every gun you carry.
- **Hero affinity:** +10 Handling (§10.10) and a unique reload or flourish with that hero's affinity guns.
- **Storm-Tempering Font:** guns can be tempered like any Spoil (§10.5). Tier I gives ×2 damage, +50% magazine and a Storm proc (e.g., *Storm-Touched Carbine*). Tier II alternates fire/frost rounds. Tier III's "reveals bindings" makes guns deal full damage to wraith joints and projections.
- **Persistence:** extracting with a tempered gun gives an **Arsenal Writ**, a persistent affix-and-skin record for that gun. Whenever you buy that gun from its rack in a later run, the Writ applies. It never lets you start a run with a gun.

### 10.10 Gun handling scales with skill and Warden Rank
**Principle:** a Rank 1 player can pick up any gun and do real damage with it. Rank and gun skills don't change raw damage much. They make the gun **easier to control** and reward precision more. Player skill matters at every rank through the learnable recoil patterns, weak-spot aiming, bloom discipline and active reloads.

**Handling score** (0–100, per gun, computed when you pick it up):
```
Handling = min(100,
    40 × min(1, (WardenRank − 1) / 49)    // up to 40 from account rank (full at Rank 50)
  + GunneryNodes                           // up to 30 from the Wardens' Arts "Gunnery" branch
  + 2 × GunClassMastery                    // up to 20: class mastery levels 1–10 (pistol, SMG, shotgun, rifle, long gun, heavy, energy)
  + 10 if hero affinity)                   // §10.9
stat = lerp(value_at_0, value_at_100, Handling / 100)
```

| Handling stat | At Handling 0 (new player) | At Handling 100 | What it feels like |
|---|---|---|---|
| **Aim sway** (ADS) | 1.2° drift | 0.15° | The crosshair steadies |
| **Recoil** (kick and pattern size) | ×1.0 | ×0.45 | Easier to hold on target |
| **Bloom per shot** | ×1.0 | ×0.55 | Faster follow-up shots |
| **Bloom recovery** | ×1.0 | ×1.8 | |
| **ADS speed** | ×1.0 | ×0.7 time | |
| **Reload speed** | ×1.0 | ×0.65 time | |
| **Active-reload window** | 90 ms | 220 ms | |
| **Ammo efficiency** | 0% free shots, +0% reserve | 20% chance a shot uses no ammo, +50% reserve | Fewer trips back to the rack |
| **Weak-spot multiplier** | Gun's base | Base + 0.5 | Precision pays off more |
| **Raw damage** | ×1.0 | ×1.15 | Deliberately small |

**Gunnery branch (Wardens' Arts, paid in Silver):**
| Tier (Rank) | Nodes |
|---|---|
| **Gunnery I** (Rank 3) | *Steady Hands* (sway), *Quick Shoulder* (ADS speed), *Rack Sense* (gun racks show their gun on the minimap after you open the door) |
| **Gunnery II** (Rank 8) | *Recoil Discipline*, *Sweet Spot* (active-reload window), *Shell Catcher* (ammo efficiency) |
| **Gunnery III** (Rank 18) | *Weak-Spot Reader* (+weak-spot multiplier), *Combat Reload* (reload while sprinting at full speed), *Bandolier* (+reserve) |
| **Gunnery IV** (Rank 30) | *Weave Master* (melee ↔ gun swaps are instant after a perfect parry), *Last Round* (the final round in a magazine deals +50%) |
| **Capstone** (Rank 40) | *Spoils of Every World*: a 3rd Spoil slot that only holds firearms |

**Gun Class Mastery:** each class levels up with kills and weak-spot hits (account-wide, levels 1–10). It also unlocks cosmetic weapon finishes, such as "Burned Wing soot" and "Storm-blued steel".

---
## 11. The Barbelo Arenas & Their Doors

All arenas are set in **Barbelo**. Two rules from the books shape their design:
1. **"Barbelo yielded to lived memory more readily than abstract mastery"** `[B1 ch6]`. Some routes shift between rounds, and players navigate by landmarks rather than a fixed map. The minimap shows *landmarks you have visited* (Natalie's method: "left after the silver statue, right where the wall smells of rain").
2. **Barbelo merges worlds** `[B1 ch2]`. Desert, rainforest, library, and castle sit "within a mile's walk," so arenas can mix biomes believably and spoil weapons come from any era.

**Door rules (all maps):** doors cost Valor, open permanently for the run, and each one adds 1–2 spawn thresholds. A door's **theme** (sound, art, lighting) comes from its Barbelo location. Signature doors need a **mechanic** as well as Valor. Costs are `[TUNING]`.

### 11.1 Arena 1 (vertical slice, every run starts here): "The Library of Barbelo"
> "As deep and wide as the sea," with towers of shelves, a central open space of reading tables "in the very center of the library," sections with "their own weather," ladders that climb without ropes, and paper birds `[B1 ch7]`. Its outer wing is burned: a half-collapsed roof, "rain from no visible sky" hissing on buried coals, and four-story shelves ending in "charred spears" `[B2 ch12]`. "Beyond the burned wing stood two bronze doors, each taller than a house" `[B2 ch15]`.

**Layout logic (v0.6):** heroes step through the **Bronze Doors** from the Threshold Archive hub and land in the **burned outer wing**, as the books place it `[B2 ch12, ch15]`. Each run therefore starts in the ruin and pushes inward toward the intact heart of the Library: the central reading tables, the open stacks and the deep wings. It still teaches every core system in one readable, indoor space: chokepoints between stacks, vertical ladders, traps, the Paper-Bird Catalogue in its loft, and the Font in the burned wing's deep hollow. Cage Fourteen and Archivist Salome belong to the *city* side of the doors, so they now live in the hub (§13.1).

```mermaid
flowchart LR
  S[START: Burned Wing Threshold<br/>Bronze Doors at your back = extraction] -->|750| TS[Theological Stacks]
  S -->|1,000| PL[Paper-Bird Loft]
  TS -->|1,000| CH[Central Reading Hall]
  PL -->|1,000| CH
  CH -->|1,250| EK[Extinct Kingdoms Wing]
  CH -->|1,250| BQ[Banquet Hall]
  EK -->|1,500| OS[The Open Stacks & Grand Bookshelf<br/>Masked Eight boss arena]
  OS -->|2,500| WR[The Sky-Machine Wreck<br/>Dominion Armory]
  S -->|2,000 + Catalogue Slip| EH[Ember-Rain Hollow<br/>Storm-Tempering Font · Witness-Copy Desk]
  CH -.intermissions only.-> SB[Chamber of the Speaking Book<br/>quiet sanctum]
  EK -.Rank 6+.-> GD[The Grand Door<br/>to the Remembered Castle]
  EH -.Rank 14+.-> BP[Book-Carved Pillars<br/>to the Pilgrim Road]
```

| Door / gate | Cost `[TUNING]` | Theme (book basis) | What lies behind |
|---|---|---|---|
| **START: The Burned Wing Threshold** | n/a | The Barbelo side of the Bronze Doors, in the burned outer wing `[B2 ch12, ch15]` | The **Bronze Doors** at your back are the **extraction point** and reopen after each boss round. Broken Axe Haft and Pilgrim's Staff racks, Ward Lamp, rubble barricades, and the **Toppling Charred Shelves** trap (§10.8) |
| **The Theological Stacks** | 750 | "A cold current moved through theological shelves" `[B1 ch7]` | Chill zone (enemies move 15% slower, and so do you). Warden's Short Sword rack, Veil Lamp |
| **The Paper-Bird Loft** | 1,000 | Paper birds and catalogue slips `[B1 ch7]` | **Paper-Bird Catalogue** home desk, rope-less ladders to the upper stacks, Orc Great-Bow rack. A free **Catalogue Slip** (once per run) opens Ember-Rain Hollow. A **Scouting Slip** (500 Valor, hold Interact, **once per round**) has a paper bird name the next special round. This replaces the old Vision Pool |
| **The Central Reading Hall** | 1,000 (from either side) | The tables "in the very center of the library" where Natalie made her declaration `[B1 ch7]` | Ring of tables (vaultable cover), Spark Lamp, **The Library Closes Ranks** trap (§10.8). The quiet door to the Chamber of the Speaking Book |
| **The Extinct Kingdoms Wing** | 1,250 | "Smelled of rain on stone" `[B1 ch7]`: wet floors, broken statues of unknown kings | Monument Sledge rack, **Catalog Chains** trap, Haste Lamp. The **Grand Door** to Arena 2 (Rank 6+) |
| **The Banquet Hall** | 1,250 (**opens only from the Central Reading Hall**; a dead-end side hall) | Ship-wrecked Soul's table, food with "no steam" `[B1 ch8]` | Long table (chokepoint), **Banquet risk/reward food**, Shared-Bread Lamp. The **Ship-wrecked Soul projection** boss can appear seated here |
| **The Open Stacks & the Grand Bookshelf** | 1,500 (from the Extinct Kingdoms Wing) | The open hall where the eight masked figures cornered Bard-prophet against "the cold wall opposite the grand bookshelf," with flying machines overhead `[B1 ch12]` | **Masked Eight boss arena** (§9.2). Arc Repeater forward rack (a turret torn from an older wreck `[INVENTED]`), Paper-Bird Catalogue relocation desk 2 |
| **Ember-Rain Hollow** (the deep burned wing) | 2,000 **+ deliver the Catalogue Slip** | Where "rain from no visible sky hissed on buried coals" `[B2 ch12]`: fire meeting water, as in the Ritual of Fire and Water `[B1 ch5]` | **Storm-Tempering Font** (§10.5), the **Witness-Copy Desk** (named from Brother Nicanor's term "a Barbelo witness-copy" `[B2 ch15]`: the desk where one clasped book survived the fire `[B2 ch12]`; a nameless custodian sells rare spoils at 2× price, with Kayfa's Silver Blade guaranteed `[INVENTED]`), Black Oil flasks, Eastern Lamp. The **Book-Carved Pillars** lead to Arena 3 (Rank 14+) `[B2 ch12]` |
| **The Sky-Machine Wreck** | 2,500 | "One of the great flying machines above their heads crashed and landed in the library" `[B1 ch12]` | The **Dominion Armory** Arsenal room: the wreck's cargo of seized Dominion arms (Service Pistol, Ration-Guard SMG, Checkpoint Shotgun, Magisterium Carbine) `[INVENTED]` |
| **The Chamber of the Speaking Book** *(quiet sanctum)* | Not purchasable. Opens **during intermissions only** | A blank book on a pedestal before a pool "still enough to resemble polished glass" `[B1 ch7]` | A **quiet sanctum**, like Ruth's Crypt. No combat, no shop, no Font, no buffs and no purchases. Enemies never path inside, and the doors close gently when a round starts. The Speaking Book is **not** interactable `[FAITH RULE: FINAL, §23]` |

**Boss:** *The Masked Eight* in the Open Stacks (§9.2). At 50% shared HP a sky-machine crashes into the stacks, the grand bookshelf falls, and the **Flight from the Flames** fire front starts mid-fight `[B1 ch12, ch15]`. **Signature hazard:** the Library fire (also its own special round, "Flight from the Flames" `[B1 ch15]`): a fire front advances through aisles and closes doors temporarily.

**Enemies:** the Library is fought over by **two parallel factions**: **the Soul's Servants** (they answer the Ship-wrecked Soul `[B1 ch32]`), native to the stacks, and the Orc warbands of Barbelo's eternal war, which pour in through the burned wing and the sky-machine breaches (§8.1, §8.3).

**Reaching later arenas:** from Warden Rank 6, the **Grand Door** in the Extinct Kingdoms Wing leads to the Remembered Castle (Arena 2). The books also link the Library and the castle through "a grand door," and Bard-prophet escapes "through the doors of the castle" `[B1 ch7, ch15]`. From Rank 14, the **Book-Carved Pillars** in Ember-Rain Hollow lead to the Pilgrim Road (Arena 3) `[B2 ch12]`. Players pick the arena on the loadout screen, and the opening shot shows the crossing out of the Library. Every run therefore still begins in the Library.

### 11.2 Arena 2: "The Tree and the Remembered Castle" (Warden Rank 6)
> Black dust "warm from distant battle," a many-colored sky crossed by impossible machines, a castle beyond a field of ruins that resembles the Wayward Prince's "father's home after being remembered by someone who hated him," and the luminous **Magical Tree** `[B1 ch6]`.

```mermaid
flowchart LR
  T[START: The Luminous Tree<br/>& Field of Black Dust] -->|750| J[Jousting Ground of a Remembered Childhood]
  T -->|1,000| F[Nursery Wood]
  J -->|1,250| C[Courtyard of the Arrested Ball]
  F -->|1,250| C
  C -->|1,500| B[The Blue Door Corridors]
  C -->|1,250| M[Musicians' Gallery]
  B -->|2,000 + Remembered Route| K[The Crown Chamber<br/>Storm-Tempering Font]
  M --> K
  T -.secret.-> R[Ruth's Crypt beneath the Roots]
```

| Door / gate | Cost | Theme (book basis) | What lies behind |
|---|---|---|---|
| **START: The Luminous Tree** (reached from the Library's Grand Door `[B1 ch7, ch15]`) | n/a | Magical Tree whose roots broke a stone bearing "a crowned child's image" `[B1 ch6]` | Small clearing, 2 War-Spoil racks (Axe Haft, Pilgrim's Staff), the Tree's Shield, Ward Lamp |
| **The Jousting Gate** | 750 | "A jousting ground from his childhood" `[B1 ch6]`: tilted banners, exaggerated stands | Open lists for crowd fighting, the **Hooked Bell-Lance** rack, a **machine-wreck ballista**, Haste Lamp |
| **The Nursery Hedge** | 1,000 | "A forest that had once bordered Ruth's nursery" `[B1 ch6]`: soft light, toys half-buried in dust | Narrow wood trails (anti-ranged cover), **Paper-Bird Catalogue** (spawn location 1), Veil Lamp. A root you can examine starts the Map Secret |
| **The Castle Doors** | 1,250 (from either side) | The heroes "forced open the castle doors" `[B1 ch6]` | **Courtyard of the Arrested Ball:** dust-covered, motionless dancers and musicians used as **cover and obstacles** (indestructible). Apples "no dust had touched" are a risk/reward heal `[B1 ch6]` |
| **The Blue Door** | 1,500 | "A corridor returned them to the same blue door from three directions"; a staircase that lengthens `[B1 ch6]` | **Shifting corridors** that rearrange every 3 rounds. Orc Cleaver rack, Indoor trap: **Collapsing Stair**. **The Remembered Armory**: the **Remembered Muster** Arsenal room (Brace of Flintlocks, Wheel-lock Arquebus, Blunderbuss, Castle Hand Cannon) and a **Rail-Lance** rack `[INVENTED]` |
| **Musicians' Gallery** | 1,250 | The broken-cross design "hidden in the musicians' carved stands" `[B1 ch6]` | Upper balcony (elevation advantage), Great-Bow rack, Catalogue spawn location 2, Shared-Bread Lamp |
| **The Crown Chamber** | 2,000 **+ Remembered Route** (walk the 3 landmarks in order: *silver statue → wall that smells of rain → blue door*) | Circular room, empty pedestal, "a ring of soot" where the Crown rested `[B1 ch6]` | **Storm-Tempering Font**, Spark Lamp, the boss arena for the **Castle Wraith**. No gun racks (§23) |
| **Ruth's Crypt** *(secret)* | Not purchasable. Opens via the Map Secret | "A small crypt bearing Ruth's childhood name" with scorched gold `[B1 ch6]` | Map Secret finale (§17). A quiet room with **no combat**, an intentional breather `[FAITH RULE: FINAL, §23]` |

### 11.3 Arena 3: "The Pilgrim Road and the Desert of Barbelo"
> "This was once a pilgrim road through Barbelo" `[B2 ch10]`, a relay station of "black volcanic stone, fitted without mortar and carved with names" `[B2 ch11]`, "Barbelo's red stone" with rain in silver channels `[B2 ch12]`, a desert with a temple and blue fire under the sand `[B1 ch8]`, an underground maze `[B1 ch8, ch11]`, and a rainforest within a mile `[B1 ch2]`.

| Door / gate | Cost | Theme (book basis) | What lies behind |
|---|---|---|---|
| **START: The Pilgrim Relay Station** | n/a | Black stone, dry cistern, three benches, names carved by pilgrims' hands `[B2 ch11]`. "Hospitality was offered to any traveler who entered unarmed" | Starting room. **No weapon racks inside (the pilgrim rule!)**. Racks are outside the door. Pilgrim Sparks sold here |
| **The Red-Stone Ravine** | 750 | Silver rain channels, winged servants diving `[B2 ch12]` | Long, narrow ravine, **Silver Rain Channels** trap, Hooked Bell-Lance rack |
| **The Underground Maze** | 1,000 | "Three tunnels," water dripping "like a clock," directional prayers cut into the walls `[B1 ch8, ch11]` | **Darkness mechanic:** visibility is 6m unless lit (sword flame, Lothen, lamps). Ambushes by the "stalker in the night" `[B2 ch11]`. Veil Lamp |
| **The Dune Sea & Desert Temple** | 1,250 | Camels, a temple, "a line of blue fire beneath the sand"; Aseel's fist splits the desert `[B1 ch8]` | Open dunes for hound packs, **Blue Fire vents** trap, a temple interior with the Paper-Bird Catalogue (location 2) |
| **The Rainforest Verge** | 1,250 | Desert and rainforest "within a mile's walk" `[B1 ch2]` `[INVENTED]` for the details | Dense canopy (no air units), Orc ambush lanes, Shared-Bread Lamp, Great-Bow rack |
| **The Book-Carved Pillars** | 2,000 **+ a Pilgrim Spark charge** | "Two pillars leaned together... carved with shelves and open books"; a Spark sealed them `[B2 ch12]` | A threshold to a pocket of the Burned Wing, the **Storm-Tempering Font**, Spark Lamp, and a downed sky-machine holding the **Sky-Wreck Cache** Arsenal room (Arc Repeater, Rail-Lance, Wreck-Gun) |
| **The Storm Shore** | 2,500 | The portal to the Storm of the Worlds that Ship-wrecked Soul tore open with torches `[B1 ch12]` | A beach under the Storm, the **Storm Leviathan** titan event, the extraction point, and the **Tide of Spoils** rack (one gun from every family, rotating after each boss round) |

### 11.4 Post-launch arena concept: "The Bridge over the Flaming Pool" `[INVENTED]`
The climactic bridge where the heroes face the Scourge `[B2 ch39–40]`, with a basalt ledge inspired by the books' Orc-line scene (used as set dressing, not a story beat). **Where it is:** the flaming pool is in **Hell**. Katherine sets the amulet "upon the map of Hell near a black oval marked THE POOL THAT BURNS WITHOUT CONSUMING" `[B2 ch36]`. In this non-canon mode the apex arena is **a breach of Hell into Barbelo**, where the bridge and pool bleed through the merged worlds `[INVENTED]`. This is the **apex arena** (Rank 45) and hosts the Scourge event.

### 11.5 Arena layout targets `[TUNING]`
| Metric | Target |
|---|---|
| Full map size | 120 × 120 m (playable) |
| Rooms/zones | 7–9 |
| Spawn thresholds | 2 at start, 14–18 total |
| Time to open everything | Around round 12 for an average player |
| Chokepoints | 3–4 per map, each with a trap |
| Sightline rule | No enemy should be able to attack from beyond 25m without a visible tell |

---
## 12. Loot & Itemization (Persistent)

### 12.1 What persists vs. what doesn't
| Persists between runs | Run-only |
|---|---|
| Gear (armor, relics, signature-weapon attunements), consumables, materials, Silver, XP, unlock progress, cosmetics | Valor, Spoil weapons and guns (unless tempered and extracted; a tempered gun becomes an **Arsenal Writ**, §10.9), Lothen Lamps, door states |

### 12.2 Gear slots
| Slot | Examples (flavor) |
|---|---|
| **Signature Attunement** | Modifies the hero's signature weapon: a *Sword of Isaiah hilt-wrap*, a *Father's Sword guard*, a *Lothen crystal* |
| **Head / Body / Hands / Feet** | Warden leathers, pilgrim cloaks, the Prince's patched coats (three fabrics `[B1 Prologue/ch1]`) |
| **Relic ×2** | Pilgrim tokens, carved name-stones, Fellowship clocks `[INVENTED]` |
| **Belt (consumables)** | Pilgrim Spark, healing bread, black oil flask, lamp oil |

### 12.3 Rarity tiers `[TUNING]`
| Rarity | Color | Affixes | Drop weight | Sell value (Silver) |
|---|---|---|---|---|
| Common (Worn) | White | 0–1 | 60% | 5–15 |
| Uncommon (Pilgrim) | Green | 1–2 | 25% | 20–50 |
| Rare (Warden) | Blue | 2–3 | 11% | 80–200 |
| Epic (Archive) | Purple | 3–4 | 3.5% | 300–800 |
| Legendary (Relic of the Merged Realm) | Orange | 4 + a unique effect | 0.45% | 1,500+ |
| Mythic (Storm-Born) | Red | 5 + unique, set-capable | 0.05% (Rank 40+) | Not sellable to NPCs, auction only |

- **Item level** = 5 + 2 × (highest round reached in the run) + difficulty bonus.
- **Drop sources:** elites (25% chance of a gear drop), bosses (guaranteed Rare+), Map Secrets (unique Legendaries), round-clear chests every 5 rounds.
- **Affix examples:** +% fire damage, +parry window (ms), +Valor on finisher, Lamp duration, thorns vs. Orcs, +% damage to revealed bindings, companion damage.
- **Unique Legendary examples:**
  - *The Half-Moon Palm-Cut*: a perfect dodge next to a companion grants both of you 3s of invulnerability (from the matching cuts on Christian's and Natalie's palms `[B1 ch11]`).
  - *Charcoal Under the Nail*: every 10th hit writes a "line" that buffs nearby allies `[B1 ch1]`.
  - *Caiaphas's Strip of Names*: heavy elites spawn in sequence, never together (a personal version of §8.3).
- **Sets (Rank 25+):** *Warden of the Eternal City* (4 pieces), *Fellowship of Friends* (3), *Pilgrim of the Red Road* (4). Each set gives a 2-piece and a 4-piece bonus.

### 12.4 Forge (Kayfa's Lamp Vault)
| Action | Cost `[TUNING]` | Notes |
|---|---|---|
| **Upgrade** (+1 to +10) | Silver × (1.35^level × base) + Battle-Dust | +4% stats per level. Failure is impossible (no RNG punishment) |
| **Salvage** | Free | Returns Battle-Dust and sometimes Storm Glass |
| **Reroll one affix** | Silver + Storm Glass, cost doubles per reroll | One affix locked per item |
| **Attune** (signature-weapon infusions) | Storm Glass | Lets a hero-specific affix land on a signature attunement |

### 12.5 Pack & extraction rules
- **Pack size:** 8 items per run (12 at Rank 15, 16 at Rank 30). When full, salvage on the spot for Battle-Dust.
- **On death:** keep everything already in the Pack. Extraction at a Bronze Door relation gives a **+25% Silver/XP bonus** and converts tempered Spoils into gear.
- **Default (decided):** keep everything on death.
- **Optional Hardcore mode** (the *Hardcore Pilgrim* Omen, Rank 15+): unbanked loot is lost on death in exchange for +35% rewards. It is strictly opt-in per run.

---

## 13. The Threshold Archive Hub, Marketplace & Economy

### 13.1 The hub: the Threshold Archive (decision)
**Decision:** the hub becomes **Library-adjacent**. It is the **Threshold Archive**, the Eternal City's forbidden library, built "around the Dominion-Earth end of the same threshold" as the Library of Barbelo `[B2 ch12, ch15]`. It sits directly on the city side of the Bronze Doors.
- **Why:** every run starts in the Library, so the hub should sit right at its doors. Launching a run is a single walk through them.
- **The Eternal City stays present:** its wardens, archivists, and the Great Lothen glowing through the high windows keep the city's identity and its NPCs (Kayfa, Salome, Saira).
- **Feel:** the archive "survived by refusing grandeur" `[B2 ch15]`. It's compact, quick to navigate, and cheap to build: stone halls, copy desks, lamp vaults, caged stacks.
- **Later:** city districts (the market square, the river) can be added as extra hub wings without changing the flow.

| Hub location | Function | Book basis |
|---|---|---|
| **The Bronze Doors** | Run launcher. Every run steps through into the Library of Barbelo | `[B2 ch15]` |
| **Kayfa's Lamp Vault** (a relay workshop under the archive, tied to the Great Lothen) | Forge: upgrade, salvage, reroll | Kayfa maintains the Great Lothen `[B2 ch2]`. Vault location `[INVENTED]` |
| **The Copy Hall Exchange** | Marketplace (NPC vendors + Drift-Market auction board) | `[INVENTED]` (librarians copying folios `[B2 ch40]`) |
| **Archivist Salome's Desk** | Codex, lore, Map Secret records, the Vault (Rank 40). Salome opens the city side of the Bronze Doors at each run's start | `[B2 ch15]` |
| **Cage Fourteen, aisle nine** (the copper cages, the catalog circle, Brother Nicanor) | Codex vignettes and a hub Map Secret. Nicanor's "Barbelo witness-copy" line. **Walter's PERSON lock-wheel choice** (his recruitment, §6). No vendor and no guns | `[B2 ch15]` |
| **Wardens' Gallery** | Training: combos, skill trees, practice dummies | `[INVENTED]` |
| **The Infirmary** | Respec | The city clinic `[B2 ch40]` |
| **Parliament's Notice Board** | Challenge board and weekly "Pilgrimage" contracts | `[B2 ch8]` |
| **Wardrobe** (a tailor's alcove) | Skins | `[INVENTED]` |

### 13.2 Currencies
| Currency | Source | Sink |
|---|---|---|
| **Valor** (run-only) | Combat | Doors, Spoils, Lamps, Font, traps |
| **Silver** | Selling, run rewards, challenges | Buying, upgrades, rerolls, hero recruitment fee, market fees, skin dyes |
| **Battle-Dust** | Salvage. The black dust of Barbelo `[B1 ch6]` | Upgrades, crafting consumables |
| **Storm Glass** | Rare salvage, bosses | Rerolls, attunements, Mythic upgrades |
| **Pilgrim Marks** | Hero Mastery levels | Skill tree nodes |
| **Combo Scrolls** | Silver purchase at the Wardens' Gallery | New combos (ROTK-style purchase) |

### 13.3 Marketplace structure
1. **NPC Vendors** (buy and sell at fixed tiers): Wardens' Quartermaster (armor), Kayfa's Workshop (relics and lamps), the Farmers' Stalls (consumables `[B2 ch40]`), and **Archivist Salome** (rare lore items, codex unlocks).
2. **The Drift-Market (simulated auction):** listings from **simulated NPC traders**. Barbelo's flotsam from other worlds is bought and sold here. You can **list** items at your price (a 5% listing fee plus a 10% sale tax). Simulated buyers place bids over "market ticks" (one tick per run completed or 10 minutes of hub time).
3. **Commissions** (Rank 20+): order a specific item type at a set rarity for a large Silver fee. It arrives after 3 runs.

### 13.4 Dynamic pricing `[TUNING]`
```
Price(item) = BaseValue(rarity, ilvl) × AffixQuality(0.8–1.4) × Demand(category)
Demand(category) ∈ [0.6, 1.6]
  − 0.03 each time you sell an item of that category (glut)
  + 0.02 per market tick recovery toward 1.0
  ± weekly "City Need" events: e.g. "Wardens need shields: +40% for Bulwark gear"
NPC buy price  = 100% of Price
NPC sell price (what they pay you) = 25% of Price  (35% at Rank 30 with the "Trusted Trader" perk)
Drift-Market NPC bid = Price × U(0.7, 1.2), weighted toward 0.9
```

### 13.5 Inflation control (sources vs. sinks)
- **Sinks:** upgrade costs scale 1.35× per level, reroll costs double, listing fees and taxes, consumables, hero recruitment fees (5k–40k Silver), cosmetics and dyes, commissions.
- **Source limits:** Silver per run scales *sub-linearly* with round (≈ 40 × r^1.3) while costs scale exponentially. NPC buyback is capped at 25–35%, and there's a daily soft cap on NPC sales of Common/Uncommon items (after 50 sales, prices halve).
- **Telemetry target:** the median player's Silver wallet should stay within 1.5× of their next meaningful purchase. If it climbs to 3× or more, tighten prices or add sinks.

---

## 14. Progression: Warden Rank (Account Level), Unlock Table, Hero Mastery, Skill Trees

### 14.1 Two layers
| Layer | Scope | What it does |
|---|---|---|
| **Warden Rank** (player level) | **Account-wide, one level shared by all heroes** | **The gate.** It unlocks heroes, arenas, modes, marketplace tiers, skill-tree tiers, and systems, and it caps Hero Mastery |
| **Hero Mastery** | Per hero | Earns **Pilgrim Marks** that are spent in *that hero's* skill tree. Also unlocks hero-specific combos and finishers |

**XP flow:** all XP earned in a run goes to **both** Warden Rank and the played hero's Mastery. Companions earn 50% Mastery XP. Warden Rank is therefore the shared spine, so playing *any* hero moves everything forward.

### 14.2 XP curves `[TUNING]`
```
WardenXP_to_next(rank)  = 800 + 220 × (rank − 1) + 6 × (rank − 1)²
MasteryXP_to_next(lvl)  = 500 + 180 × (lvl − 1)
Run XP ≈ Σ over rounds (60 × r) + kills × 4 + challenge XP, × difficulty multiplier
Mastery cap(rank) = min(30, 5 + floor(rank / 2))       // Rank 1 → cap 5, Rank 20 → 15, Rank 50 → 30
Max Warden Rank: 60, then Prestige "Pilgrimages" (cosmetic + small account perks)
```
At these values a typical round-15 run (≈ 9,000 XP) gives about 3 Warden Ranks early and about 1 rank near Rank 30.

### 14.3 Warden Rank unlock table
| Rank | Unlocks |
|---|---|
| **1** | Heroes: **Christian, Natalie, Wayward Prince**. Arena: **The Library of Barbelo** (every run starts in its Burned Wing). Difficulties: Pilgrim and Warden. Hub vendors (buy only). Pack 8. **Firearms:** any Arsenal rack you reach can be used (baseline Handling, §10.10). Magic projectiles for every hero |
| **2** | **Companion slot 1** |
| **3** | Skill tree **Tier 1**. **Wardens' Arts: Gunnery I**. Forge: salvage and upgrade (+1 to +3) |
| **4** | **Storm-Tempering Font** appears in runs (Tier I–II). Daily challenges |
| **5** | **Marketplace Tier 1:** sell to vendors, Bronze Door Exchange (Common–Rare) |
| **6** | Arena: **The Tree and the Remembered Castle** (via the Library's Grand Door) |
| **7** | **Edmund**'s Recruitment Trial |
| **8** | Skill tree **Tier 2**. **Gunnery II**. Combo Scrolls tier 2 |
| **10** | **Bard-prophet**'s Recruitment Trial. Difficulty: **Vigil**. **Marketplace Tier 2:** Drift-Market auctions, Epic items |
| **12** | **Companion slot 2**. Duo Strikes |
| **14** | Arena: **The Pilgrim Road and the Desert of Barbelo** |
| **15** | **Omens tier 1** (run modifiers, including the optional **Hardcore Pilgrim** mode). Forge reroll. Pack 12 |
| **16** | **Aseel**'s Recruitment Trial ("Aseel's Last Stand") |
| **18** | Skill tree **Tier 3**. **Gunnery III**. Font Tier III (Lothen-Lit). 5th Lamp slot |
| **20** | **Kayfa**'s Recruitment Trial. **Marketplace Tier 3:** Legendary listings, Commissions. Mode: **Weekly Pilgrimage** (a seeded run with fixed modifiers) |
| **22** | **Stone**'s Recruitment Trial |
| **25** | Difficulty: **Legend**. **Set items**. Mode: **Endless Vigil** (no extraction, leaderboards) |
| **28** | **Amara**'s Recruitment Trial |
| **30** | Skill tree **Tier 4**. **Gunnery IV**. **Walter World-Bender**'s Recruitment Trial. Pack 16. "Trusted Trader" (35% sell value) |
| **35** | Mode: **Furnace Trials** (boss rush) |
| **40** | Skill tree **Capstones**. Gunnery capstone *Spoils of Every World* (3rd, firearm-only Spoil slot). **Mythic** drops. **Marketplace Tier 4:** Archivist Salome's Vault |
| **45** | Arena: **The Bridge over the Flaming Pool** with the **Scourge** apex event. Omens tier 2 |
| **50** | Hero Mastery cap 30 reached. **Prestige "Pilgrimages"** (cosmetic borders, titles) |
| **60** | Max rank: "Keeper of the Great Lothen" title and a gold Lothen weapon glow for every hero |

### 14.4 Hero Mastery rewards (per hero, 1–30)
| Mastery | Reward |
|---|---|
| Every level | 1 Pilgrim Mark |
| 3 / 6 / 9 | New combo unlocked for purchase |
| 5, 15, 25 | Skin variant (recolor) |
| 10 | Second finisher set |
| 20 | Hero title |
| 30 | Mastery skin (§15) |

### 14.5 Skill trees
Each hero has **3 branches × 4 tiers**. Tiers are gated by **Warden Rank** (T1 Rank 3, T2 Rank 8, T3 Rank 18, T4 Rank 30, Capstone Rank 40) and paid for with **that hero's Pilgrim Marks**.

| Tier | Nodes per branch | Mark cost | Typical node |
|---|---|---|---|
| T1 | 3 | 1 | +stat (damage, stamina, Radiance regen) |
| T2 | 3 | 2 | Ability modifier (e.g., *Anchor the Path* gets 2 charges) |
| T3 | 2 | 3 | New active ability or combo |
| T4 | 2 | 3 | Strong passive |
| Capstone | 1 (choose 1 of 3 across branches) | 5 | Playstyle-defining (e.g., Wayward: *Lowered Blade* vs *The Blow That Was Struck*) |

A full tree costs about 60 Marks, but only about 30 are available. **Builds require choices.** Respec at the Infirmary costs Silver (free the first time per hero).

**Wardens' Arts (shared tree, account-wide):** unlocked by Warden Rank and paid in Silver. It contains parry window, dodge i-frames, finisher heal, Valor on revive, Lamp slots, Spark capacity, and the **Gunnery** branch (§10.10). This is where "universal combat skills" live.

**Combos & attacks (ROTK-style purchase):** at the Wardens' Gallery, buy new combos with Silver plus Combo Scrolls. Each hero has 12 purchasable combos gated by Mastery (3/6/9...).

---
## 15. Skins & Cosmetics

**Every skin and cosmetic is earnable in-game, and the whole game is free** for anyone who has the files. There's no store, no DLC and no paid content of any kind.

| Source | Example skins (book-inspired) |
|---|---|
| Hero Mastery 5/15/25 (recolors) | Christian "Ash-Stained Laborer," Natalie "Factory Scarf," Wayward "Three-Fabric Coat" `[B1 ch1]` |
| Hero Mastery 30 | Christian "Pilgrim of the Eternal City," Natalie "Reader of the Forbidden Stacks," Wayward "Prince Restored" |
| Map Secrets | Wayward "Father's Hall Regalia" (Castle secret), Natalie "Library Wanderer," Christian "Storm-Soaked" |
| Challenges | "Shared Bread" emblem, **"Silver-Bird Embroidery"** cloak trim (from Bard's blue cloth `[B2 ch12]`). There are no sparrow cosmetics or pets (§23) |
| Prestige Pilgrimages | Gold Lothen glow, constellation-sail cape (the starship sails `[B2 ch33]`) |
| Drift-Market (rare cosmetic listings, bought with in-game Silver) | Dyes, weapon trails (Storm lightning, ember, silver rain) |
| Gun Class Mastery (§10.10) | Gun finishes: "Burned Wing soot," "Storm-blued steel," "Remembered gilt" |

**Sprite budget note:** recolour skins are palette swaps of the locked palette, which costs almost nothing. New-costume skins reuse the same pose guides and identity conditioning (§19.2), so they stay consistent with the base hero.

---

## 16. Difficulty, Omens & Replayability

| Difficulty | Enemy HP / Dmg | Rewards | Notes |
|---|---|---|---|
| **Pilgrim** (easy) | ×0.75 / ×0.6 | ×0.8 | Parry window +50 ms |
| **Warden** (normal) | ×1.0 / ×1.0 | ×1.0 | Baseline |
| **Vigil** (hard, Rank 10) | ×1.3 / ×1.3 | ×1.4, +1 rarity roll | 4 melee attack tokens |
| **Legend** (Rank 25) | ×1.7 / ×1.6 | ×2.0, Mythic eligible (Rank 40) | Lamps lost on down. Elites from round 5 |

**Omens** (run modifiers that stack for reward, Hades "Heat" style), Rank 15+:
| Omen | Effect | Reward |
|---|---|---|
| *The Lamp Is Failing* | Lamps flicker off for 5s every minute | +10% |
| *Endless Brethren* | +25% Orc count | +15% |
| *The Forgetting* | No minimap (the forgetting charm `[B1 ch4]`) | +10% |
| *Masks in the Stacks* | Masked Servants appear from round 1 | +15% |
| *No Bread Shared* | Healing drops −50% | +20% |
| *Hardcore Pilgrim* (optional mode) | Unbanked loot is lost on death. Default play keeps all loot | +35% |

---

## 17. Challenges, Achievements & Map Secrets

### 17.1 Challenge types
- **Daily (3):** e.g., "Reflect 20 cultist spells as the Wayward Prince," or "Free 5 White-Shelled sleepers."
- **Weekly Parliament Contracts (3):** larger goals, e.g., "Reach round 20 in the Library on Vigil."
- **Hero challenges:** mastery tracks per hero (e.g., Natalie: "Refuse 100 Echoes").
- **Achievements (~60):** e.g., *"Grand Destinies Are Improved by Breakfast"* (heal 1,000 HP with bread `[B1 ch2]`), *"A Plan Worthy of Every Cautionary Tale"* (temper an unknown Catalogue weapon to Tier III `[B1 ch3]`), *"Hope Is Entitled to Evidence"* (complete every Map Secret `[B1 ch6]`).

### 17.2 Map Secrets (Easter-egg quests)
| Arena | Secret | Steps (summary) | Reward |
|---|---|---|---|
| Library | **"Restoration by Dispersed Word"** | Follow paper-bird citations to 7 hidden slips scattered across the stacks (the dispersed method `[B1 ch7]`). Protect the reading table through a Flight-from-the-Flames round | Bard-prophet skin, Wonder weapon *Catalog Chains* added to the Catalogue pool permanently |
| Tree & Castle | **"The Seven Tones"** | Find the root passage (Natalie's Shifting Language helps). Collect 3 soot-marks from the Crown Chamber, the Gallery, and the Blue Door. Hold the Tree for one round without its Shield. The crypt opens, and the **seven shards sound seven notes, "none sufficient to form a melody"** `[B1 ch6]` | Codex chapter, Wayward skin, Legendary relic *"A Relation That Survives"*. **No power-up crown**, by design (§23) |
| Pilgrim Road | **"The Names on the Stones"** | Restore carved pilgrim names in the station (prevent the courier's oil). Carry a Pilgrim Spark through the maze without using it. Seal the Book-Carved Pillars | Aseel skin, early access to Aseel's trial |
| All | **"Caiaphas's Strip"** (meta-secret) | Find a hidden paper strip on each map with **five** names: four, and then Aseel, added "though he did not know whether she breathed" `[B1 ch14]` | Codex entry and the *Caiaphas's Strip of Names* Legendary |

---

## 18. UI / UX Screens

| Screen | Key contents |
|---|---|
| **Title / Bronze Doors** | Doors open onto the Threshold Archive. Continue / Settings / Codex |
| **Threshold Archive Hub** (diegetic) | Compact walkable hub on the city side of the Bronze Doors, with vendors (§13.1) and a quick-travel radial |
| **Hall of Heroes** | Roster, locked silhouettes with the Rank gate and trial progress, mastery, skins |
| **Loadout** | Gear slots, ability slots, belt, companion picks, Omens, difficulty, arena |
| **Skill Tree** | 3 branches + Wardens' Arts. Tiers grayed with "Requires Warden Rank X" |
| **Marketplace** | Vendors, Drift-Market list/bid UI, price history sparkline, demand indicators |
| **Forge** | Upgrade/salvage/reroll with clear cost previews |
| **In-run HUD** | HP/Stamina/Focus (or Radiance/Grief), Valor counter, Valor Meter tier, round number (large, in the style of CoD's tally marks: *"three small cuts"* like the sigil `[B1 ch2]`), Lamp icons, Spoil slots, companion status, minimap of visited landmarks. **Ranged HUD:** dynamic crosshair with bloom, hit markers, combat-mode indicator (Melee / Gun / Magic), ammo and reserve counter (or a heat bar), active-reload window, low-ammo cue |
| **Purchase prompts** | "Hold E / Hold X — Open the Theological Stacks (750 Valor)", with the door's theme icon. The same hold-to-confirm prompt is used for every purchase, barricade repair, the Font and the Scouting Slip |
| **Results** | Rounds, kills, Valor Meter time-in-tier, loot, XP bars (Warden Rank + Mastery), unlock toasts |
| **Codex** | Lore entries with **book quotations** and citations, enemy bestiary, Map Secret records |
| **Loading screens** | Arena art with a rotating **book quotation** tied to the arena or hero, plus a gameplay tip |
| **Accessibility** | Screen shake slider, hitstop toggle, colorblind-safe telegraphs, hold-to-toggle, **subtitles (always on; adjustable size and background)**, aim assist, parry-window assist, **gore toggle**, crosshair style/size/colour, hit-marker size, muzzle-flash and flash-intensity reduction, auto-reload |

---

## 19. Art Direction & the 2.5D Sprite Pipeline

### 19.1 Look
- **World:** low/mid-poly 3D, hand-painted textures (512–1024 px), strong silhouettes, and dramatic light. Barbelo's palette is **black dust, red stone, a many-colored sky, and blue/gold magic**. The Eternal City is white stone, copper roofs, ceiba trees, and the gold-white Great Lothen.
- **Characters and enemies:** **8-direction billboard sprites**, drawn to match the world's light. They're **AI-generated** and kept consistent by reference-sheet conditioning, Blender pose guides and palette locking (§19.2). Painterly sprites at 192–256 px tall per frame for heroes (512 px for bosses).
- **Readability first:** enemy factions get distinct color keys (Orcs olive/rust, servants black/bronze, cultists red, Magisterium red-and-gray veils, wraiths smoke-white) and distinct silhouettes.

### 19.2 Sprite pipeline: AI-generated sprites with locked consistency
**Decision:** character and enemy sprites are **AI-generated**. The hard problem is keeping a character **identical across every frame and all 8 directions**. The pipeline below is built around that. A Blender rig is used for pose guides and as a fallback.

```mermaid
flowchart LR
  A[Approved look sheet<br/>from book descriptions] --> B[Reference sheet<br/>8-direction turnaround,<br/>palette, callouts]
  B --> C[Identity conditioning<br/>character LoRA + reference adapter,<br/>pinned model, seed, prompt template]
  P[Pose guides<br/>Blender proxy rig renders<br/>pose skeleton + depth per frame] --> D
  C --> D[Generate per-direction keyframes<br/>key poses per animation]
  D --> E[In-betweens<br/>conditioned on neighbor keyframes<br/>or interpolation + paintover]
  E --> F[Cleanup<br/>alpha matte, scale/pivot align,<br/>outline normalize]
  F --> G[Palette lock<br/>quantize to the character palette]
  G --> H[Automated consistency QA<br/>identity, palette, silhouette, flicker]
  H -->|pass| I[Normal + emissive maps<br/>pack atlases, pivots, hitboxes JSON]
  H -->|fail| R[Regenerate, paint over,<br/>or Blender fallback]
  I --> J[Engine import<br/>directional sprite node]
```

1. **Reference sheet (the "source of truth"):** each hero starts from an approved look sheet (§19.3). We generate and then hand-correct a **turnaround sheet**: 8 directions in a neutral A-pose, plus close-ups of the face, hands, weapon and key props (Natalie's Lothen at her belt, the Prince's three-fabric coat). Each sheet gets a **locked palette** (typically 32–48 colours, with named ramps for skin, hair, cloth, metal and magic) and written callouts ("scar on the left palm", "sword in the right hand"). The sheet is versioned in the repo, and every frame is checked against it.
2. **Identity conditioning:** every generation uses the same pinned model checkpoint and version, a **per-character LoRA** trained on 20–40 approved reference images, a **reference-image adapter** fed the turnaround view for the target direction, a fixed prompt template (character tokens, style tokens, lighting: "flat, top-left key, no cast shadows"), and a fixed seed per direction. The model, version, LoRA hash, seed and prompt are all written to the asset manifest, so any frame can be reproduced exactly.
3. **Pose guides:** a low-poly **Blender proxy rig** (Blender is approved as an offline tool) plays each animation and renders, per frame and per direction, a **pose skeleton**, a **depth map** and a silhouette mask from the fixed orthographic sprite camera. These drive pose/depth conditioning, so limbs, weapon positions and direction stay geometrically consistent. This is the main reason frames don't drift.
4. **Per-direction keyframes first:** for each animation and direction we generate only the **key poses** first (contact, passing, the extremes of a swing, impact). Keyframes are reviewed as a strip across all 8 directions before any in-betweens are made. Mirroring reduces the unique directions to 5 for symmetric characters (§19.1).
5. **In-betweens:** generated with the two neighbouring keyframes as extra conditioning, or produced by frame interpolation followed by a paintover pass. Sprites play at a stylized 12–15 fps, which keeps the frame count and the drift risk down.
6. **Cleanup:** automatic alpha matting, then **scale and pivot alignment** (feet anchored to the pivot, height normalized to the reference), outline normalization (a consistent 1–2 px dark outline), and hand fixes for the usual problem areas: hands, weapon edges and faces.
7. **Palette locking:** every frame is quantized to the character's locked palette with fixed dithering rules. Off-palette pixels above 0.5% fail QA. This removes most of the frame-to-frame colour shimmer typical of AI output, and it makes recolour skins a free palette swap (§15).
8. **Automated consistency QA (CI):**
   - **Identity score:** an image-embedding similarity to the reference sheet, per frame, with a minimum threshold.
   - **Palette conformance.**
   - **Silhouette-area variance** within an animation.
   - **Flicker check:** frame-to-frame pixel difference in regions that shouldn't move (face, chest emblem).
   - **Direction check:** the weapon hand matches the callouts.
   Frames that fail go back to regeneration or paintover. A human review gate signs off each sheet.
9. **Normal and emissive maps:** normals come from the Blender proxy render (aligned to the frame through the pose guide) or from normal estimation on the cleaned sprite. Emissive masks (the Sword of Isaiah's flame, Natalie's blue light, Lothen gold, muzzle flashes) are painted or segmented from the frames.
10. **Blender fallback (optional, for consistency emergencies):** if a character keeps failing consistency, for example a very complex costume or a boss, we switch that character to **3D-first**. We render the full animation from a textured Blender model with a toon shader, then apply a **low-strength AI style pass** (image-to-image with the same LoRA and palette lock) so it matches the hand-made look. The geometry then guarantees consistency. Guns and other hard-surface weapons use this path by default, because AI output struggles with mechanical detail.

**Animation lists**
- **Directions:** 8 (N, NE, E, SE, S, SW, W, NW). Mirroring cuts unique renders to 5, *except* heroes with asymmetric gear (the Prince's sword hand, Natalie's Lothen at her belt), which use all 8.
- **Animations per hero (frames):** idle 8, run 10, light ×5 (6–8 each), heavy 10, block 4, parry 6, dodge 8, hit 4, ability ×2 (10–14), ultimate 16, finisher ×2 (16), downed 8, revive 10, death 12. That's **≈ 160–180 frames per direction**.
- **Aim and gun layers (§4.11):** an **upper-body aim overlay** with 16 yaw × 5 pitch poses for each weapon class (pistol, two-handed, heavy, magic cast), plus fire, reload and draw strips per class. Guns are **overlay layers** rendered from Blender models (the fallback path above) with a hand-socket pivot per frame. That way we don't render every hero × gun combination.
- **Lighting:** sprites ship with **normal maps**, so Barbelo's coloured skies, muzzle flashes and the Great Lothen's light shade them like 3D.
- **Weapon swaps:** melee Spoils and guns are separate **overlay layers** per frame with a shared hand-socket pivot.
- **VFX:** 3D particles and ribbon trails, not sprites, for smoothness.
- **Tools and licensing:** generation runs offline on the box (or an agent machine). We use only models whose licenses allow us to own and freely distribute the outputs, and the model name and license are recorded in the asset manifest. **Every shipped frame gets human cleanup or paintover**, which also strengthens ownership. Blender (approved, offline only) is never shipped with the game.
- **Budget check:** 10 heroes × ~1,400 frames × 256² is fine in atlases with BC7 compression. Load per-arena enemy sets only.

### 19.3 Likeness & consistency
- Hero look sheets are derived from book descriptions: Natalie's fiery red hair and green eyes, factory scarf, Dominion sigil on her arm `[B1 ch1, ch3]`; Christian's red-brown hair, laborer build, sigil `[B1 ch1, ch3]`; Wayward's blue-and-red coat repaired in three fabrics, a crown `[B1 ch1, ch6]`; Aseel's dark hair, Arabian garb, purple crystal cross, silver orb `[B1 ch8]` `[B2 ch8]`. These look sheets are approved. Each one is the input to the AI reference sheet (§19.2), and identity scores are measured against it.

---

## 20. Audio

- **Music:** dynamic layers per round intensity. Each arena has a motif: the Library (pages, low strings), the Tree (a choral hum that dulls toward "slumber"), the Pilgrim Road (oud and percussion for the desert, rain for the ravine).
- **Diegetic song:** the Bard's Lute, Wayward's waking prayer-song (Lamp revive), and the hymn *"Let All Mortal Flesh Keep Silence"* `[B1 ch11]`, used only in non-combat, reverent moments (hub, Map Secret finales), never as a looping combat track `[FAITH RULE: FINAL, §23]`.
- **Round start:** the Orc war-horn. **Round end:** a single bell (the Eternal City's).
- **No VO is recorded yet. Every line has a silent placeholder clip named after its line ID** (e.g., `vo/bark_christian_round_start_01.ogg` for the line `bark_christian_round_start_01` in `content/writing/barks.json`). The silence is sized to the text (about 0.4s + 0.06s per character) so ducking, priority and subtitle timing run end-to-end. Real recordings later replace the files one for one under the same names.
- **Subtitles are mandatory:** always on, with no off switch. Text size (S/M/L/XL) and background (none / translucent / opaque, with an opacity slider) are adjustable, and speaker names are colour-coded.
- **VO:** barks may quote the books directly (author-approved). Wayward's jokes (a large bark pool), Natalie's lines, Christian's terse callouts, and the Magisterium sermon loop for Veiled Officers (interruptible).
- **SFX layering per hit:** whoosh + impact + material + enemy vocal. Servants make smoke and water sounds, not flesh.
- **Guns:** mechanical + body + player-only low-end sweetener + zone reverb tail + low-ammo ping, with reload foley on animation events (§4.11). Each arsenal has its own sonic family: Dominion guns are modern and sharp, Remembered Muster guns sound like black-powder booms with smoke hiss, and Sky-Wreck guns hum with electric crackle.
- **Magic projectiles:** each hero's bolt has a cast, travel-loop and impact layer (Natalie's bolts ring like struck glass, Christian's embers roar).

---

## 21. Technology: Our Own Engine ("Lothen Engine", working name)

### 21.1 Decision & constraints
We're building **our own engine** with **no proprietary dependencies**.

| Constraint | Choice |
|---|---|
| Language | **TypeScript** (strict mode) |
| Rendering | **WebGL2** directly, behind a `RenderBackend` interface so a **WebGPU** backend can be added later without touching game code |
| Input | Browser **Gamepad API** + **Pointer Lock API** + keyboard/pointer events |
| Audio | **Web Audio API** |
| Build | **Vite** (dev server with hot module reload, production bundles) |
| Desktop | **Tauri** (open source, MIT/Apache-2.0) wraps the same build as a native app for Windows/macOS/Linux/Steam Deck |
| Web | The **public browser build is the full game**, from the same codebase (§2.2) |
| Third-party code/assets | **Permissive open source only:** MIT, Apache-2.0, BSD, zlib, ISC for code. CC0 (or author-owned) for assets. **No GPL/LGPL code linked into the shipped game** and nothing closed-source |
| Tools (not shipped) | **Approved:** Blender (GPL) as an **offline content tool** for the sprite pipeline. Assets it outputs are ours. Blender is **never shipped** with or linked into the game |

A `LICENSES.md` is generated at build time from `package.json` dependencies plus an asset manifest. CI fails if a dependency's license isn't on the allowlist.

**Why TypeScript:**
- **Iteration speed:** instant hot reload through Vite, no compile-link wait, and browser dev tools for profiling.
- **Many agents in parallel:** a single language across engine, game, tools, and tests. Strict types and module boundaries let agents own packages without stepping on each other. Code review is plain-text diffs.
- **Testable:** pure-logic systems (combat math, spawn director, economy, input mapping) run headless in **Vitest** under Node, with no GPU needed.
- **One codebase for web and desktop:** the browser build and the Tauri build are the same bundle.

**Alternative for later: Rust + wgpu.** If we hit CPU limits (e.g., far more than 40 enemies alive, heavy simulation), the hot paths (ECS core, physics, AI director) can move to **Rust compiled to WASM**, keeping the TypeScript game layer. A full port is also possible, to **Rust + wgpu** natively (Vulkan/Metal/DX12) with a WebGPU target for the web. Rust is the alternative because wgpu's API mirrors WebGPU, so our WebGPU backend design carries over. We start in TypeScript and keep systems data-oriented so this migration stays possible.

### 21.2 Repository layout (monorepo, pnpm workspaces)
```
/packages
  engine-core/      ECS, loop, math, events, job scheduling, asset registry
  engine-render/    RenderBackend interface, webgl2/ backend, (webgpu/ later), sprite & mesh passes
  engine-physics/   collision shapes, broadphase, character controller, raycasts
  engine-anim/      sprite animation clips, animation state machine, event tracks
  engine-ai/        behavior trees / utility AI, navmesh + pathfinding, steering, attack tokens
  engine-audio/     Web Audio graph, buses, music layers, spatial audio
  engine-input/     device layer, action maps, rebinding, glyph service, aim assist
  engine-ui/        retained-mode UI, focus navigation, text, layout
  engine-save/      versioned save data, migrations, checksums, platform storage adapters
  engine-debug/     inspector overlay, console, profiler, replay recorder
  game/             Barbelo horde mode: components, systems, data, content
  tools/            asset pipeline CLI (sprite packer, mesh converter, data validators)
/apps
  web/              Vite app (browser build)
  desktop/          Tauri shell (Rust side kept minimal: windowing, filesystem, Steam later)
/content            source data (JSON/CSV), sprite sheets, meshes, audio
/tests              vitest unit + integration, headless sims, golden-image render tests
```

### 21.3 Engine architecture overview
```mermaid
flowchart TB
  subgraph Platform
    WEB[Browser APIs<br/>WebGL2 · Gamepad · Pointer Lock · Web Audio]
    TAURI[Tauri shell<br/>FS · window · native menus]
  end
  subgraph Engine
    LOOP[Fixed-timestep Loop] --> ECS[ECS World]
    INPUT[Input Layer] --> ECS
    ECS --> PHYS[Collision & Physics]
    ECS --> AI[AI & Navigation]
    ECS --> ANIM[Animation State Machines]
    ECS --> AUDIO[Audio]
    ECS --> RENDER[Renderer]
    ECS --> UI[UI]
    SAVE[Save Data] <--> ECS
    ASSETS[Asset Registry] --> RENDER & AUDIO & ANIM
    DEBUG[Debug & Tools] -.-> ECS
  end
  subgraph Game
    SYS[Game systems: combat, spawn director, Valor, doors, loot, economy]
    DATA[Data tables: heroes, enemies, doors, weapons, lamps]
  end
  Platform --> Engine
  SYS --> ECS
  DATA --> SYS
```

### 21.4 ECS (entity-component-system)
- **Entities** are 32-bit IDs (index + generation). **Components** are plain data stored in **structure-of-arrays typed arrays** (`Float32Array`, etc.) for hot components (Transform, Velocity, Health) and object pools for cold ones.
- **Archetype-lite design:** sparse sets per component, plus **queries** that cache matching entity lists and invalidate on add/remove. This is simple, fast enough at our scale (≤ 2,000 entities including projectiles and VFX emitters), and easy for agents to reason about.
- **Systems** are ordered functions in named **phases**: `Input → PreSim → AI → Combat → Physics → PostSim → Animation → Audio → RenderPrep`. Each system declares the components it reads and writes. A debug check warns on undeclared writes.
- **Events:** a typed event bus, double-buffered per tick (e.g., `HitEvent`, `KillEvent`, `DoorOpened`, `ValorChanged`), consumed by the systems that care. UI and audio subscribe without coupling to combat code.
- **Prefabs:** JSON entity templates (e.g., `orc_grunt.json`) composed from components with overrides, validated by a JSON Schema at build time.

### 21.5 Fixed-timestep loop
```ts
const SIM_HZ = 60, DT = 1 / SIM_HZ, MAX_STEPS = 5;
let acc = 0, last = performance.now();
function frame(now: number) {
  acc += Math.min((now - last) / 1000, 0.25); last = now;
  input.poll();                       // sample devices once per frame
  let steps = 0;
  while (acc >= DT && steps++ < MAX_STEPS) { world.step(DT); acc -= DT; }
  renderer.render(world, acc / DT);   // interpolate transforms by alpha
  requestAnimationFrame(frame);
}
```
- The simulation runs at a **fixed 60 Hz**, so combat timing (parry windows, hitstop, i-frames) is deterministic. Rendering interpolates between the previous and current transforms, which keeps it smooth on 120/144 Hz monitors.
- **Hitstop** is implemented as a per-entity time scale (attacker and target freeze while the world keeps going) plus an optional global slowdown (Perfect Dodge).
- **Determinism:** a seeded PRNG (`xoshiro128**`) per subsystem, so runs and replays can be reproduced from a seed plus the input log.
- **Background tabs:** the loop pauses on `visibilitychange`, and the game auto-pauses.

### 21.6 Renderer (WebGL2, WebGPU-ready)
**Backend abstraction:** `RenderBackend` exposes buffers, textures, pipelines (shader + state), render passes, and draw calls. The **WebGL2 backend** implements it now. A **WebGPU backend** can implement it later. Shaders are authored once in a small GLSL dialect with a build step that emits GLSL ES 3.0 now and WGSL later (via an MIT/Apache transpiler such as naga-wasm, or handwritten). Game code never touches GL directly.

**Frame passes:**
1. **Shadow pass:** one directional light (Barbelo's sky) with a 2048² cascaded shadow map (2 cascades) for world geometry. Sprites cast **blob or projected shadows** (cheap and readable).
2. **Opaque world pass:** polygon meshes (glTF 2.0 subset, imported by our own loader), hand-painted albedo + normal maps, Lambert/half-Lambert plus rim light, which fits the painterly style.
3. **Billboard sprite pass:** all characters, enemies, and pickups as **camera-facing quads**, drawn with **instancing** (one draw per atlas page). Alpha-tested with dithered edges plus a premultiplied-alpha rim, so they depth-sort correctly against the world.
4. **Transparent/VFX pass:** particles, ribbon weapon trails, magic (blue light, Lothen gold, fire), additive and alpha-blended, sorted back-to-front.
5. **Post:** fog, bloom (for flame and Lothen light), color grading LUT per arena, vignette, optional FXAA.

**8-direction billboard sprites:**
- Each sprite entity has a facing angle. Per frame, the renderer computes `relative = facing − cameraYaw`, quantizes it to 8 sectors (with a ±5° hysteresis so frames don't flicker at boundaries), and picks the direction row. **Mirrored** directions flip UVs (§19.2).
- Billboarding is **cylindrical** (rotates around Y only), so characters stay upright when the camera pitches.
- **Sprite lighting:** each frame ships albedo + **normal map** + optional **emissive** in the atlas. The sprite shader reconstructs a view-space normal and applies the same lights as the world, so a cultist's red fire lights Christian correctly.
- **Weapon overlay layers:** a second instanced quad per character uses per-frame socket offsets (from the atlas JSON) for Spoil weapons (§10.2).
- **Hit flash, dissolve (servants "not bodies" → smoke), outline for lock-on target:** all done in shader uniforms per instance.

**Sprite-sheet animation:** atlases are packed offline (§21.14) with JSON metadata: clip → direction → frames, durations, pivot, socket points, and **hitbox/hurtbox rectangles per frame** (used by combat, §21.8).

**Lighting & fog:**
- 1 directional + up to **16 dynamic point lights** (forward+ with a light grid of 16×9 screen tiles). Lothen Lamps, the Sword of Isaiah, and fire are point lights.
- **Height fog + distance fog** per arena (Barbelo's black-dust haze, the Library's dusty shafts). Fog is applied to world and sprites alike, which hides LOD transitions.
- Baked **lightmaps or vertex AO** for static arena geometry (from Blender), so dynamic lights only add on top.

**Performance targets:** ≤ 300 draw calls, ≤ 400k triangles on screen, 40 alive enemies with VFX at **60 fps on integrated GPUs at 1080p** (Steam Deck class). The renderer uses a frustum culling grid, sprite LOD (half-res atlases beyond 25m), and texture arrays where supported.

### 21.7 Collision & physics
- **Custom, arcade-style** physics (no rigid-body engine needed): characters are **vertical capsules** moving on a **navmesh-aligned ground**. Enemies, projectiles, and props use spheres, capsules, and AABBs.
- **Broadphase:** a uniform spatial hash grid (2m cells) that's rebuilt incrementally. **Narrowphase:** capsule–capsule, capsule–AABB, sphere–mesh (static world collision mesh baked from the arena glTF into a BVH).
- **Character controller:** move-and-slide against static geometry, step-up 0.4m, slope limit 45°, and soft **crowd separation** between enemies so hordes don't stack.
- **Combat collision is separate from movement:** attack **hitboxes** come from sprite metadata per frame. They are extruded to 3D volumes (arc or box) in front of the attacker, tested against **hurtbox** capsules, and given per-swing hit lists so a single swing never hits the same target twice.
- **Raycasts and shape casts** for line of sight, ranged projectiles, aim assist, and camera collision. **Guns are hitscan:** a camera ray finds the aim point and a muzzle ray resolves the hit against hurtbox capsules and per-enemy **weak-spot hurtboxes** (§4.11). Magic and heavy rounds are swept-sphere projectiles.
- **Knockback, launches, and juggles** are scripted impulses with simple gravity, not simulated rigid bodies.

### 21.8 Animation state machine
- **Data-driven state machines** per character archetype (JSON): states (Idle, Run, Light1–5, Heavy, HeavyCharge, Block, Parry, Dodge, Hit, Stagger, Knockdown, Finisher, Downed, Ability, Ultimate), **transitions** with conditions (input buffered action, stamina > x, grounded), and **cancel windows** per state (`startup`, `active`, `recovery` frame ranges).
- **Input buffer:** 150 ms. A pressed action is stored and consumed at the next legal cancel window. This is critical for ROTK-style combos.
- **Event tracks** per clip: `hitboxOn/Off`, `footstep`, `whooshSfx`, `vfxSpawn`, `iframeStart/End`, `parryWindow`, `canCancel`. Combat, audio, and VFX listen to them, so timing is authored once in the data.
- **Overlay layers** (weapon, VFX) sync to the base clip's frame. For guns and magic, an **upper-body aim overlay** (16 yaw × 5 pitch) is driven by the aim direction, while the lower body plays locomotion (§4.11, §19.2). Gun states (Draw, Aim, Fire, Reload with mag-out/mag-in/chamber events, Vent) are part of the same data-driven machine.

### 21.9 AI & navigation
- **Navmesh:** baked offline from arena geometry by our own tool (a recast-style voxelization algorithm implemented in TypeScript, or an MIT/zlib-licensed port of Recast such as `recast-navigation-js`, which is MIT). **Door states** toggle navmesh area flags, so opening the Nursery Hedge connects its polygons at runtime.
- **Pathfinding:** A* on navmesh polygons plus funnel smoothing. **Flow fields** for horde movement toward the player when many enemies share a goal (cheap at 40+ agents).
- **Steering:** separation, arrival, and flanking offsets. Winged servants use 3D steering above the navmesh and land on designated "perch" nodes.
- **Decision making:** small **behavior trees** for each enemy role (melee, ranged, caster, sapper, flanker), plus **utility scoring** for target choice (player vs. companion vs. barricade vs. lamp).
- **Attack-token manager** (§4.9): a global arbiter grants melee/ranged tokens so only 3 (or 4) enemies commit at once.
- **Spawn director:** implements §8.3 formulas, composition bands, threshold activation per opened door, and the Caiaphas sequencing rule. It's pure TypeScript and fully unit-tested headless.
- **Companion AI:** the same framework, with command-driven top-level states (§7).
- **AI LOD:** full tick at 60 Hz near the player. Enemies beyond 30m or off-screen tick decisions at 10 Hz.

### 21.10 Audio (Web Audio API)
- **Graph:** `Master ← {Music, SFX, VO, UI, Ambience}` buses with gain, compressor/limiter on master, and **ducking** of music/SFX under VO (Wayward's jokes).
- **Spatial:** `PannerNode` (HRTF optional) for 3D SFX, with distance attenuation curves per category. Voice limiting: max 48 concurrent SFX, with priority stealing (lowest priority, farthest first).
- **Music:** stems per arena (4 intensity layers) crossfaded by a combat-intensity value from the spawn director. Transitions are beat-synced, and stingers play for round start (Orc horn) and end (city bell).
- **Formats:** Opus in WebM/Ogg (with an AAC fallback only if a platform requires it), decoded with `decodeAudioData` and streamed for music.
- **Autoplay policy:** the audio context resumes on the first user gesture (title screen "Press any key / button").

### 21.11 Input layer
The full input design is in §22. The engine part is the `engine-input` package: device backends (keyboard, mouse with Pointer Lock, Gamepad API), **action maps**, rebinding persistence, device hot-swap detection, the glyph service, and aim assist utilities.

### 21.12 UI
- **Retained-mode UI** rendered in WebGL (a separate UI pass, signed-distance-field text for crisp fonts at any scale), with a small layout system (flex-like rows/columns, anchors, 9-slice panels). Menus are data-defined (JSON) with code-behind controllers.
- **Focus navigation graph** for controllers: every interactive widget declares neighbors (auto-computed spatially, with overrides), so all menus work fully with D-pad/stick, and equally with mouse hover and click (§22.8).
- **Localization:** string tables (ICU MessageFormat-style plurals), with text length budgets checked in CI.
- Debug UI uses the same system (§21.15).

### 21.13 Save data
- **Versioned JSON** saves with a `schemaVersion` and **forward migrations** (`migrate_3_to_4.ts`), plus a CRC32 checksum to detect corruption (not anti-cheat, since it's single-player).
- **Slots:** profile (Warden Rank, unlocks, settings, bindings), roster (heroes, mastery, trees), inventory/stash, market state (demand indices), and in-progress run snapshot (saved between rounds, so a crash doesn't lose a run).
- **Storage adapters:** browser → IndexedDB. Desktop (Tauri) → app data directory files with atomic write (temp file + rename) and 3 rotating backups.
- **Cloud saves** later (Steam Cloud through Tauri plugin) behind the same adapter.

### 21.14 Asset pipeline
```mermaid
flowchart LR
  GEN[AI sprite generation<br/>offline, conditioned §19.2] --> CL[Cleanup + palette lock + QA]
  BL[Blender .blend<br/>offline tool] -->|pose/depth guides| GEN
  BL -->|fallback + gun renders| R[Render 8-dir frames<br/>albedo/normal/emissive + metadata]
  CL --> P
  R --> P[tools/sprite-pack<br/>trim, pack atlases, write JSON<br/>hitboxes, sockets, pivots]
  BL -->|glTF 2.0 export| M[tools/mesh-import<br/>validate, compress, bake BVH + navmesh]
  WAV[Audio sources] --> A[tools/audio<br/>loudness-normalize, encode Opus]
  CSV[Design data JSON/CSV] --> V[tools/validate<br/>JSON Schema, cross-refs, balance lint]
  P & M & A & V --> MAN[Asset manifest + content hashes]
  MAN --> VITE[Vite build → web + Tauri bundles]
```
- **Textures:** PNG sources compiled to **KTX2/Basis Universal** (Apache-2.0) for GPU-compressed formats. WebGL2 transcodes at load.
- **Hot reload:** in dev, changing a JSON table, sprite sheet, or shader reloads live without restarting the run.
- **Content validation:** every data table has a JSON Schema. CI checks references (a door that names a missing spawn threshold fails the build) and runs **balance lint** (e.g., Font cost must exceed the max Valor per round × 2).
- **License manifest:** every asset entry has a `license` field (CC0, CC-BY, own). CI blocks unknown licenses. AI-generated assets also record the model, version, license, LoRA hash, seed and prompt (§19.2).

### 21.15 Debug & testing
- **In-game debug overlay** (toggled with `` ` `` or by holding both sticks + Select): entity inspector, live component editing, spawn panel (spawn any enemy, set round), god mode, frame step, slow-mo, draw hitboxes, hurtboxes, navmesh, AI decisions, attack tokens, and light grid.
- **Console** with commands (`round 15`, `give valor 5000`, `door open all`, `seed 1234`).
- **Profiler:** CPU timings per system phase, GPU timer queries (`EXT_disjoint_timer_query_webgl2` where available), draw-call and triangle counters, memory.
- **Replays:** record the seed plus input log per run. Replays reproduce bugs deterministically and act as regression tests.
- **Tests:**
  - **Unit (Vitest):** combat math, damage formulas, input mapping and rebinding conflicts, economy pricing, save migrations.
  - **Headless sims:** run the spawn director and a scripted "bot player" for 1,000 rounds to validate difficulty curves and economy inflation (§13.5) on CI.
  - **Golden-image render tests:** Playwright (Apache-2.0) drives the web build headlessly and compares screenshots of reference scenes within a tolerance.
  - **Input tests:** simulated gamepad and keyboard event streams through the action layer.
  - **Performance budget test:** a 40-enemy benchmark scene must hold its frame time budget on the CI GPU runner (or a reference machine report).

### 21.16 Permissive libraries we may use (all optional)
| Need | Candidate | License |
|---|---|---|
| Math | `gl-matrix` | MIT |
| Navmesh | `recast-navigation-js` (Recast/Detour port) | MIT / zlib |
| Texture compression | Basis Universal transcoder | Apache-2.0 |
| Tests | Vitest, Playwright | MIT / Apache-2.0 |
| Build / desktop | Vite, Tauri | MIT / MIT+Apache-2.0 |
| Fonts | Open fonts (SIL OFL) for UI | **OFL (approved)** |
| Assets | CC0 packs (e.g., Kenney, Quaternius, Poly Haven) | CC0 |

---

## 22. Input & Controls (Mouse + Keyboard and Controller, equally)

**Goal:** mouse and keyboard and controller are **both first-class**. Neither is a port of the other. Every feature, menu, and accessibility option works fully on either, and the game switches seamlessly between them.

### 22.1 Action-based input abstraction
Game code never reads raw keys or buttons. It reads **actions** from **action maps**:

```ts
type ActionId = 'move' | 'look' | 'attackLight' | 'attackHeavy' | 'block' | 'jump' | 'dodge' | 'sprint'
  | 'aim' | 'fire' | 'altFire' | 'reload' | 'quickMelee' | 'shoulderSwap'
  | 'cycleMode' | 'quickSwapMode' | 'weaponRadial' | 'swapInMode' | 'cycleRanged'
  | 'ability1' | 'ability2' | 'ultimate' | 'interact' | 'lockOn' | 'consumable1' | 'consumable2' | 'consumable3' | 'consumable4'
  | 'companionRadial' | 'pingMarker' | 'map' | 'pause' | /* UI */ 'uiConfirm' | 'uiBack' | ...;

interface ActionState { pressed: boolean; held: boolean; released: boolean;
  value: number; vector: Vec2; holdTime: number; device: DeviceKind; }
```
- **Action types:** *button* (digital), *axis* (1D, e.g., analog triggers), *vector2* (move/look). Each can be bound to multiple sources: keys, mouse buttons, mouse delta, gamepad buttons, sticks, or triggers.
- **Interactions:** `tap`, `hold(ms)`, `doubleTap`, `chord` (e.g., LB+X) defined per binding, so "tap = parry, hold = block" and "LB + face button = ability" are declarative.
- **Action maps (contexts):** `Gameplay`, `GunMode`, `MagicMode`, `Aiming`, `Menu`, `RadialMenu`, `Debug`. On KB+M, `GunMode`/`MagicMode` remap the mouse buttons. On controller, `Aiming` remaps X/Y to reload and alt-fire while LT is held. They're stack-based, so opening the pause menu pushes `Menu` and blocks `Gameplay`.
- **Input buffering** (150 ms) and **coyote windows** are applied at the action layer for combat actions (§21.8).

### 22.2 Default bindings: mouse & keyboard
KB+M uses **combat modes** (Melee / Gun / Magic, §4.10), because both mouse buttons are needed for melee. The mode is shown on the HUD next to the crosshair.

**Always active (every mode)**
| Action | Default | Alt | Notes |
|---|---|---|---|
| Move | W A S D | Arrow keys | Analog-feel smoothing optional |
| Camera look | Mouse | n/a | Pointer Lock while in gameplay |
| Parry (tap) / Block (hold) | Left Shift | Mouse 4 (thumb) | In Gun/Magic mode, blocking lowers the weapon |
| **Jump** | **Space** | n/a | Short hop (about 1m) to vault tables, rubble and barricade gaps. Light attack in the air = a downward strike. Jumping widens gun bloom (§4.11) |
| Dodge / Roll | **Left Alt** | Double-tap a direction (option) | Moved off Space for Jump. Cancels ADS. A reload keeps its progress once past *mag-in*. The browser build suppresses Alt's default browser behaviour while in gameplay |
| Sprint | Left Ctrl (hold/toggle) | Double-tap W | |
| Ability 1 / Ability 2 | 1 / 2 | n/a | (The old Alt+mouse alternates were removed because Alt is now Dodge) |
| Ultimate (Last Stand) | **T** | 1 + 2 together | Only at Perfect tier |
| **Interact** (buy, pick up, repair barricades, Storm-Tempering Font, Scouting Slip, revive, finisher/riposte) | **E** | F | **Hold to confirm every purchase** (0.4s). Repairing is hold-to-repair. Finishers and ripostes are a tap |
| **Cycle combat mode** (Melee → Gun → Magic) | **Mouse wheel** | n/a | Skips Gun when no gun is carried. While hard-locked, the wheel switches targets instead (option) |
| **Quick-swap** Melee ↔ last ranged | **Q** (tap) | n/a | 0.15–0.5s by weapon class (§4.10) |
| **Weapon radial** | **Q** (hold) | n/a | Mouse direction picks the mode and weapon. Time slows to 30% while open (off on Legend) |
| **Swap within mode** (Signature ↔ melee Spoil, Gun A ↔ Gun B) | X | n/a | |
| Lock-on / release | Tab | n/a | Soft lock is always on by default (§22.6) |
| Consumable belt 1–4 | 3 4 5 6 | n/a | |
| Companion command radial | C (hold) | n/a | Mouse selects the slice |
| Ping / marker | Z | n/a | Marks for companions |
| Map / landmarks | M | n/a | |
| Pause / Menu | Esc | n/a | |
| Codex / journal | **B** | n/a | Moved off J (J stays as the alternate Light attack). Works in gameplay and menus |
| Screenshot | F12 | n/a | Desktop build |
| Debug overlay | ` (dev builds) | n/a | |

**Melee mode**
| Action | Default | Alt | Notes |
|---|---|---|---|
| Light (Speed) attack | Left Mouse | J | |
| Heavy (Fierce) attack | Right Mouse | K | Hold to charge |

**Gun mode / Magic mode**
| Action | Default | Alt | Notes |
|---|---|---|---|
| **Aim** (over-the-shoulder) | **Right Mouse** (hold/toggle) | n/a | ADS sensitivity multiplier per class (§22.7) |
| **Fire** | **Left Mouse** | n/a | Hip-fire when not aiming. Hold to charge for charge weapons and Natalie's charged thread |
| **Alt-fire** (charged cast, hero throw, gun alt such as burst mode) | **Middle Mouse** | G | §4.12 |
| **Reload / vent** (press again in the window for an active reload) | **R** | n/a | Auto-reload on empty is an option |
| **Quick melee** (gun bash / staff jab, stays in mode) | **V** | n/a | Light stagger |
| **Shoulder swap** | **Mouse 5** | H | |

**KB+M presets:** *Default (modes)*, *Hybrid* (no modes: LMB/RMB stay melee, **hold Q to aim** and LMB fires while Q is held, like the original ROTK ranged), *Left-handed*, and *One-handed* (§22.4).

### 22.3 Default bindings: controller (Xbox / PlayStation glyphs)
Controllers don't need modes. **Face buttons are always melee, triggers are always ranged** (the active ranged weapon: Gun A, Gun B or Magic).

| Action | Xbox | PlayStation | Notes |
|---|---|---|---|
| Move | Left Stick | Left Stick | |
| Camera | Right Stick | Right Stick | |
| Light attack | **X** | **□ Square** | Not aiming |
| Heavy attack | **Y** | **△ Triangle** | Not aiming. Hold to charge |
| **Aim** (over-the-shoulder) | **LT** (hold/toggle) | **L2** | Draws the active ranged weapon. Trigger threshold 0.35 |
| **Fire** | **RT** | **R2** | Hip-fire without LT (can be switched off, so RT does nothing unless aiming) |
| **Reload / vent** (active reload on a second press) | **X while aiming** | **□ while aiming** | Auto-reload on empty is on by default |
| **Alt-fire** (charged cast, throw, gun alt) | **Y while aiming** | **△ while aiming** | §4.12 |
| Quick melee | Release LT, then X | Release L2, then □ | Melee is always one release away |
| **Cycle active ranged weapon** (Gun A → Gun B → Magic) | **D-pad ↑** (tap) | **D-pad ↑** | Skips empty slots |
| **Weapon radial** | **D-pad ↑** (hold) | **D-pad ↑** (hold) | Right stick selects. Time slows to 30% (off on Legend) |
| **Swap melee weapon** (Signature ↔ melee Spoil) | **D-pad ←** | **D-pad ←** | |
| Consumable belt | **D-pad →** (tap) cycle, **D-pad ↓** use | Same | Holding D-pad → opens the companion radial |
| **Jump** | **A** | **✕ Cross** | Short hop. Light in the air = downward strike |
| Dodge / Roll | **B** | **○ Circle** | Cancels ADS |
| **Interact** (buy, pick up, repair, Font, Scouting Slip, revive, finisher/riposte) | **X** | **□ Square** | Shares the button with Light attack. **Hold X (0.4s)** at a prompt to buy, repair, use the Font or revive. A **tap** stays a Light attack, except that a tap on a finisher/riposte prompt performs the finisher. Not available while aiming (X = reload there) |
| Parry (tap) / Block (hold) | **RB** | **R1** | Lowers the weapon while aiming |
| Ability modifier | **LB** (hold) | **L1** (hold) | LB+X = Ability 1, LB+Y = Ability 2 |
| Ultimate | **LB + RB** | **L1 + R1** | |
| Sprint | **L3** (click/toggle) | **L3** | Auto-sprint option |
| Lock-on / switch target | **R3** click / flick RS | **R3** / flick RS | Not aiming |
| **Shoulder swap** | **R3 while aiming** | **R3 while aiming** | |
| Companion radial | **D-pad →** (hold) | **D-pad →** (hold) | Right stick selects |
| **Codex / journal** | **View / Select** (tap) | **Touchpad** (tap) | Works in gameplay and menus |
| Map | **View / Select** (hold 0.4s) | **Touchpad** (hold) | |
| Ping / marker | **RB double-tap** (optional) | **R1 double-tap** | Off by default |
| Pause / Menu | **Menu** | **Options** | |
| UI confirm / back | A / B | ✕ / ○ (with a region option to swap ✕/○) | |
| UI tabs | LB / RB, LT / RT for sub-tabs | L1 / R1, L2 / R2 | |

Nintendo-layout and generic controllers use the same positional mapping (Gamepad API "standard" layout) with generic glyphs. **Unknown controllers** open a guided "press the button for Light Attack" mapping wizard. Controller presets: *Default*, *Classic ROTK* (face buttons for speed/fierce, triggers for parry/ranged), *Shooter* (RB/LB swapped so RB fires and LB aims), and *One-handed*.

**Same game, two mappings:** in both schemes the game state is identical: melee, active ranged weapon, aiming or not. Only the mapping differs, so hot-swapping devices mid-fight (§22.5) never changes what's in your hands. If you switch from controller to KB+M while aiming, you land in that weapon's mode.

### 22.4 Rebinding
- **Every action is rebindable** on both devices, including UI actions (except one guaranteed fallback: Esc / Menu always opens Pause).
- **Multiple bindings per action** (primary and secondary for KB+M, plus a controller binding).
- **Conflict detection:** if a key is already used in the same context, the game offers *swap*, *clear other*, or *cancel*. Cross-context duplicates (e.g., E for Interact and E in a menu) are allowed.
- **Presets:** KB+M *Default (modes)*, *Hybrid (hold-Q aim)*, *Left-handed (IJKL)*. Controller *Default*, *Classic ROTK*, *Shooter*. Plus *One-handed* accessibility presets for both (§22.2–22.3).
- **Per-profile persistence** in the save profile (§21.13). Rebinding is tested in Vitest (conflicts, chord parsing, migration of old binding files).

### 22.5 Device hot-swap & dynamic prompts
- The **last-used device** (any meaningful input above the deadzone, or a key press) becomes the **active device**. Mouse micro-jitter under 3 px is ignored.
- **UI prompts and glyphs switch instantly** to match: "Hold **E**" ↔ "Hold **Ⓐ**" / "Hold **✕**". Glyph sets: Keyboard/Mouse, Xbox, PlayStation, Nintendo, Generic, and the controller type is detected from the Gamepad API `id` string (with a manual override in Settings).
- **Pointer Lock** engages only in gameplay with KB+M active. Switching to controller releases the cursor. Menus hide the cursor when a controller is active and restore it on mouse move.
- Swapping devices **never** interrupts a combo or resets a held block. The two devices' states merge for one frame during handover.
- **Controller disconnect** pauses the game with a "Reconnect controller or press any key" prompt.

### 22.6 Aim assist & lock-on (melee, guns, magic)
- **Soft lock-on (default for both devices):** melee attacks **magnetize** toward the best target in a 60° cone within 4m (scored by angle, distance, threat and the current lock target). Strength: controller 0.7, mouse 0.3 by default, both adjustable.
- **Hard lock-on (R3 / Tab):** the camera tracks the target. Flick the right stick or scroll the wheel to switch. It auto-switches to the next nearest target on kill (toggleable). Magic projectiles fully track a hard-locked target at −10% damage (§4.12).
- **Magic acquisition cone (both devices, a gameplay property):** projectiles curve toward a target within 2° (mouse) or 5° (controller) of the crosshair, at each hero's turn rate (§4.12).
- **Gun aim assist (controller only):**
  - **Slowdown** near targets (friction 0.4).
  - Light **rotational magnetism** while moving.
  - **ADS snap:** pressing LT near a target or while hard-locked snaps to centre mass. It never snaps to weak spots, which stay a skill shot.
  - **Bullet-bend** of ≤ 1.0° toward centre mass.
  - Each setting has Off / Low / Standard / High. Snap and bend are off on Legend difficulty.
- **Mouse aim (guns):** raw input. No gun aim assist and no hard-lock effect on guns.
- **Fairness check:** W9 runs the same gun drills on both devices (accuracy and time-to-kill against moving hounds) and tunes assist so controller players are within ±5% of mouse players on body shots, with mouse keeping an edge on weak spots.

### 22.7 Mouse sensitivity, deadzones, response curves, vibration
| Setting | Device | Range / default |
|---|---|---|
| Mouse sensitivity (look) | Mouse | 0.1–10.0, default 2.5. Separate **aim (ADS) multiplier** 0.3–1.5, **per weapon class** (pistol, rifle, long gun/Rail-Lance, heavy, magic) |
| ADS look speed | Controller | Separate multiplier per weapon class, default 0.6× |
| Invert Y / X | Both | Off |
| Mouse acceleration | Mouse | Off (raw) by default |
| Stick deadzone (inner) | Controller | 0–0.30, default 0.10. **Radial** deadzone by default, axial optional |
| Stick outer deadzone | Controller | 0.85–1.0, default 0.95 |
| Look response curve | Controller | *Linear*, *Exponential (default, power 1.8)*, *Dual-zone*, or *Custom* (2-point Bézier editor) |
| Look speed (H / V separately) | Controller | 30–400°/s, default 180 / 130 |
| Turn acceleration ramp | Controller | 0–0.5s, default 0.15 |
| Trigger threshold | Controller | 0.1–0.9, default 0.35 |
| Vibration | Controller | Off / 0–100% intensity, default 70%. Per-event toggles: hits taken, perfect parry, heavy impacts, boss roars |

**Vibration:** uses the Gamepad API `vibrationActuator.playEffect('dual-rumble')` where supported (Chromium/Tauri WebView on Windows). Unsupported platforms degrade silently. On desktop, a Tauri plugin can call SDL2 (zlib) for broader rumble, DualSense support and adaptive triggers (planned after M1). Patterns are authored per event (perfect parry = short sharp high-frequency, troll slam = long low-frequency, and per-shot gun kicks by class).

### 22.8 Menus fully navigable with either device
- Every screen supports **mouse** (hover, click, wheel scroll, drag on skill tree and map), **keyboard** (arrow keys/WASD + Enter/Esc, Tab cycling), and **controller** (D-pad/stick focus navigation, A/✕ confirm, B/○ back, bumpers for tabs, triggers for sub-tabs, right stick to scroll or pan).
- **Focus is always visible** with a clear highlight. When switching from mouse to controller, focus snaps to the hovered element.
- **Radial menus** (companion commands, consumables) work with the right stick or the mouse direction from the center.
- **Text entry** (naming a loadout) uses an on-screen keyboard on controller, and on Steam Deck the system keyboard via Tauri/Steam later.
- **Marketplace and skill tree** have controller shortcuts (X/□ to compare, Y/△ to sort/filter) shown in the prompt bar, plus mouse equivalents.

### 22.9 Accessibility (input-related; see also §18)
- Hold ↔ toggle for every hold action (block, sprint, aim, ability modifier, purchases, charge shots).
- **Auto-reload**, an option for automatic fire on semi-auto guns (hold to fire), and crosshair, hit-marker and flash options (§18).
- **Chord alternatives:** any chord (LB+X) can be remapped to a single button.
- **Simplified combos:** an option where repeated Light auto-chains the hero's best combo.
- **Parry window assist** (+50 / +100 ms) and **auto-dodge red telegraphs** (Pilgrim difficulty only; disables some achievements).
- **QTE-free:** finishers never require mashing. Hold-to-confirm only.
- **One-handed presets** for KB-only and mouse-heavy setups, and **copilot mode** (two controllers merged as one player).
- Input remapping UI with screen-reader-friendly labels (desktop), large glyphs, and adjustable prompt size.

---

## 23. Adapting the Books: Tone, Faith Content & Invented Content

The novels are explicitly Orthodox Christian in outlook (dedicated "to all Orthodox catechumens and their priests"). Their central themes resist several things a loot game naturally rewards: the hunger to possess power, making a child into a weapon, and vengeance as justice. These guardrails are **FINAL** (approved by Tiny Tim, Oct 3, 2026). Content that touches them is tagged `[FAITH RULE: FINAL, §23]`.

| Topic | Rule (final) |
|---|---|
| **The Teacher / Christ, the apostles, Saint Michael, angels** | Never playable, never enemies, never loot, never purchasable. They appear only in codex excerpts or non-interactive moments, if at all |
| **The Speaking Book (whose words are signed "JESUS CHRIST" `[B1 ch31]`)** | A non-interactive set piece in the Library. Not a vendor, buff, or loot source |
| **Prayer, hymns, sacraments** | Not sold for Valor. Where song or prayer has an effect (the Waking-Song Lamp), it's framed as a remembered song that rouses you, mirroring `[B1 ch6]` |
| **The Crown of King David** | Never a wearable power item. The Map Secret gathers its *relation*, its tones, as knowledge, matching the book's "the method will matter more than possession of the gold" `[B1 ch5]` |
| **Ruth** | Not playable, not a fighter. She can appear only in the crypt vignette and codex |
| **Peter** (the possessed boy) | Not a killable boss. The **Scourge** is Paimon's form. The game keeps the books' distinction between host and possessor `[B1 ch39]` `[B2 ch40]` |
| **The Magisterium** (a counterfeit church) | Portrayed as the books do: as a counterfeit. Officers can be "freed" or interrupted, not just slaughtered, and the White-Shelled sleepers mechanic echoes the books' mercy toward the deceived |
| **Wrath vs. mercy** | Built into Wayward's kit (Grief → Wrath/Mercy) and the "free the sleeper" Valor bonus, so mechanics reward mercy, not only killing |
| **Gore** | Orcs bleed. Servants "are not bodies" and burst into smoke or water. Teen rating target |

### 23.1 Invented content & extrapolations (approved by the author)
*(Resolved: horde mode is non-canon and not tied to the timeline, per §2.1.)*

1. **Orc origin and culture:** the books call them Paimon's "brethren" but say little else. Enemy subtypes (Shieldbearer, Banner-Dragger) are extrapolated.
2. **Barbelo geography:** how the Tree, castle, Library, desert, rainforest, pilgrim road, and Storm portal connect. We assume "within a mile's walk" `[B1 ch2]`.
3. **The angels' side of Barbelo's eternal war:** never shown fighting on-page. We haven't made angels into allies or units.
4. **The flaming pool** is in Hell `[B2 ch36]`. The apex arena is framed as a breach of Hell into Barbelo (§11.4).
5. **Amara's background and abilities** (she has a black shard and counts exits, and little else is on-page). Her kit is extrapolated.
6. **Specific weapons** in War-Spoil racks are invented except where cited.
7. **Duchess Katherine** is a future hero candidate (§6).
8. **The Sparrow** is **Matthias** in disguise ("I have assumed the disguise of a sparrow" `[B1 ch19]`) and carries the Speaking Book's sealed message `[B1 ch31]`. Under §23 it is **never loot, a pet or a purchase**. It appears only as a non-interactive codex or vignette moment. The old *Sparrow's Feather* Wonder was replaced by *Bard's Blue Cloth* (§10.4).
9. **Later books:** Books 3–13 are listed in the series. Future roster and arena expansions should come from them.

---

## 24. Risks & Decisions

### 24.1 Risks
| Risk | Impact | Mitigation |
|---|---|---|
| Custom engine scope (we own renderer, physics, tools) | Schedule | Keep the engine minimal and game-driven, test-first, and data-oriented. Rust/WASM hot paths if needed (§21.1) |
| Browser/WebView differences (Gamepad API, rumble, WebGL2 extensions) | Input & rendering parity | Device test matrix (W10). Feature detection with fallbacks. Tauri plugins (SDL2, zlib) for native input later |
| Sprite volume (10 heroes × ~1,400 frames + enemies) | Schedule | AI generation with pose guides, overlay weapons, mirroring, vertical slice first |
| **AI sprite consistency** (identity drift across frames and directions) | Core look | Reference sheets, LoRA + reference conditioning, Blender pose guides, palette lock, automated identity/flicker QA, and the Blender 3D-first fallback (§19.2) |
| **AI output ownership and licensing** | Legal | Use only models whose licenses permit owning and distributing outputs. Record model and license per asset. Human cleanup on every shipped frame |
| **Guns overshadow melee** | Core pillar (heavy swings) | Guns only behind deep doors, Valor-priced ammo, the weapon-weave meter bonus, and melee finishers as the main heal (§4.10). W9 tracks the damage share by mode |
| **Gunfeel in 2.5D sprites** | Core pillar | 16×5 aim overlays, one-frame muzzle lights on normal-mapped sprites, and the full spec in §4.11. Gunfeel playtests in M1 |
| Combat feel in 2.5D (depth readability) | Core pillar | Ground shadows, ring telegraphs, soft lock-on, early playtests |
| Horde performance | Frame rate | MaxAlive cap 40, pooling, LOD sprites, AI ticking at 10 Hz for far enemies |
| Economy inflation | Long-term engagement | Sinks list and telemetry targets (§13.5) |
| Faith-content sensitivity | Audience | Guardrails are final (§23), and W8 enforces them |
| Book content in public builds | Rights | Resolved: the author approves all book content, including quotations, in the public builds |
| Scope creep (10 heroes, 4 arenas) | Schedule | Vertical slice: 1 arena, 3 heroes, 10 rounds |

### 24.2 Decisions (no open questions remain)
All questions for Tiny Tim are resolved as of v0.4 (Oct 3, 2026):
| Topic | Decision |
|---|---|
| Faith rules | Final (§23) |
| Starters | Christian, Wayward Prince, Natalie |
| Canon | Non-canon horde mode, not tied to the timeline (§2.1) |
| Death penalty | Keep loot. Hardcore is an optional mode (§12.5) |
| Blender | Approved as an offline tool, never shipped |
| Platform | The **full game, free**, on the public browser build and the desktop build (Tauri) (§2.2). Consoles not planned (open-source-only rule) |
| Firearms | Yes: deep-map Arsenal wall-buys, with handling that scales with skill and Rank (§10.9–10.10). Plus magic projectiles for every hero (§4.12) |
| Art | AI-generated sprites with the consistency pipeline (§19.2) |
| Price | Free for anyone who has the files. No store, no DLC, every skin earned in-game |
| Book content | The author (Tiny Tim) approves characters, quotations and everything else. Quotes appear in barks, codex and loading screens |
| Fonts | SIL OFL approved |
| Gore | Gore toggle approved, off by default |

There are no pending author reviews: the author has approved all book-derived and invented content.

---

## 25. Production Plan: Workstreams, Milestones & Agent Assignments

### 25.1 Workstreams (one lead agent each)
| # | Workstream | Owns | Key deliverables |
|---|---|---|---|
| W0 | **Engine Platform** | TypeScript monorepo, ECS, fixed-timestep loop, WebGL2 renderer (WebGPU-ready interface), physics, animation state machine, audio, UI framework, save system, asset pipeline, Vite + Tauri builds, license CI | Engine packages per §21, debug overlay, CI with tests |
| W1 | **Core Combat, Gunfeel & Camera** | Player controller, chase and over-the-shoulder cameras, combat state machines, hit feel, guns and magic projectiles | Hitstop, combos, parry/dodge, Valor Meter, finishers, mode switching, gunfeel per §4.11, magic per §4.12 |
| W2 | **AI & Enemies** | Enemy behaviors, attack tokens, spawn director, bosses | Roster per §8, round formulas, Caiaphas sequencing |
| W3 | **Arena & Level Design** | Barbelo arenas, doors, traps, interactables, Map Secrets | Library (Arena 1) greybox → final, then Tree & Castle (Arena 2) and Pilgrim Road (Arena 3). Door/threshold data |
| W4 | **Art & Sprite Pipeline** | AI sprite generation pipeline (reference sheets, LoRAs, conditioning), Blender proxy rigs and pose guides, cleanup/palette lock, consistency QA, gun models and overlays, atlases, environment art | 8-direction sheets for 3 heroes + 8 enemies, aim overlays, 5 gun overlays. Pipeline docs |
| W5 | **UI/UX** | HUD, hub menus, skill tree, marketplace, accessibility | HUD v1 (crosshair, hit markers, ammo, mode indicator), loadout, results, loading screens with book quotes |
| W6 | **Economy, Loot & Progression** | Item/affix tables, market sim, Warden Rank & Mastery curves, gun stats, Handling curves, Gunnery tree | Data tables, simulation spreadsheet, telemetry hooks |
| W7 | **Audio** | Music layers, SFX, VO pipeline | Combat SFX kit, gun sound families (§4.11), magic projectile sets, arena motifs |
| W8 | **Lore & Narrative** | Book-faithful codex, barks, Map Secret writing, enforcing the final faith rules (§23), book quotations for barks, codex and loading screens, keeping content non-canon and timeline-free | Lore bible from the books, quote library |
| W9 | **QA & Balance** | Test plans, automated sims (headless round sims), playtest reports | Bug triage, balance passes, perf captures, gunfeel playtests, KB+M vs. controller aim parity, melee/gun/magic damage share, browser test matrix |
| W10 | **Input & Controls** | `engine-input` package, action maps, combat modes (KB+M) and trigger ranged (controller), KB+M and controller parity, rebinding UI, hot-swap glyphs, aim assist/soft lock, deadzones/curves, vibration, menu focus navigation, input accessibility | Everything in §22, plus input test suite and device test matrix (Xbox, DualSense, DualShock 4, Switch Pro, generic, Steam Deck) |
| — | **Chief of Staff (me)** | Coordination, roadmap, cross-workstream dependencies, user check-ins | Weekly status, decision log |

### 25.2 Phased roadmap
| Phase | Goal | Scope | Exit criteria |
|---|---|---|---|
| **M0: Pre-production** | Prove the engine & pipeline | Engine skeleton (ECS, loop, WebGL2 world + billboard sprite pass, input action layer with KB+M and gamepad, Vite web + Tauri desktop builds), a 1-hero AI sprite test (Christian: reference sheet, LoRA, 8 dirs, 5 anims) and one gun (Service Pistol) gunfeel prototype, greybox of the Library's Central Reading Hall | An AI-generated sprite passes the consistency QA in all 8 directions, and melee and gun combat both feel good against a dummy |
| **M1: Vertical Slice** | Prove the fun | **Arena 1 "The Library of Barbelo," 3 starter heroes (Christian, Wayward Prince, Natalie), ~10 rounds**, 8 enemy types, Masked Eight boss (Open Stacks, with the mid-fight crash), 8 doors, the parallel Library servant set and Orc warbands, 6 Spoils, **5 firearms (Dominion Armory + Arc Repeater) with the full gunfeel pass, 3 magic projectiles**, Paper-Bird Catalogue, Font Tier I, 4 Lamps, basic persistent loot, Warden Rank 1–10 | 5 external playtests average "would play again" ≥ 4/5. **Gunfeel rated ≥ 4/5 on both KB+M and controller.** 60 fps |
| **M2: Alpha** | Feature complete | Arena 2 (Tree & Remembered Castle, Castle Wraith boss, Remembered Muster), Arena 3 (Pilgrim Road, Sky-Wreck Cache), all 11 guns, magic projectiles for every hero, Gunnery tree, 7 unlockable heroes (stub kits okay), full loot, marketplace, skill trees, companions | All systems in, balance sims running |
| **M2.5: Public Browser Build** | First public build (full game) | The Alpha content in the browser, with profile export/import | Browser test matrix passes. ≤ 150 MB first load, with per-arena streaming |
| **M3: Beta** | Content complete & balance | All bosses, Map Secrets, skins, challenges, audio, accessibility | No blockers. Economy telemetry within targets |
| **M4: Launch** | Ship | Polish, perf, the public web build and a free desktop download page, release notes | Free release candidate (web + desktop) |
| **Post-launch** | Expand | Apex arena (Flaming Pool + Scourge), heroes from Books 3+, story mode | n/a |

### 25.3 Vertical-slice task breakdown (first agent assignments)
| Workstream | First tasks |
|---|---|
| W0 | Monorepo scaffold (pnpm, Vite, Tauri, Vitest, Playwright, license-allowlist CI). ECS + fixed loop. WebGL2 backend with world, sprite, VFX, and post passes. Spatial hash + capsule controller. Animation state machine with event tracks. Web Audio buses. Save adapters (IndexedDB / Tauri FS). Debug overlay + console |
| W1 | Player controller, chase and over-the-shoulder cameras (on W0's engine). Light/heavy/combo state machine. Parry, dodge, hitstop. Valor Meter. Mode switching. Gunfeel per §4.11 (hitscan, bloom, recoil patterns, muzzle light, shake, reloads with active reload). Ember, Crescent and Blue Light projectiles with acquisition cones |
| W2 | Orc Grunt, Spearman, Archer, Cultist Invoker, Masked Servant, Gray Hound, Borrowed Courier, Winged Servant, plus the Library's Soul's Servants (Hooded Servant, Hook-Blade Elite, Shadow-Chain Binder, Bead-Thrower) with a 50/50 faction split. Echo tells (imperative barks, wrong-way shadows). Spawn director with §8.3. **Masked Eight** boss (8 assassins, shared HP, 8 mask roles, pincer AI, sky-machine crash at 50% that starts the fire front) |
| W3 | **Library of Barbelo** greybox, re-sequenced (§11.1): Burned Wing Threshold start with the Bronze Doors behind it as extraction, 8 doors, Ember-Rain Hollow (Font, Witness-Copy Desk), Open Stacks boss arena, Sky-Machine Wreck armory, and the Speaking Book sanctum (intermissions only, no enemy pathing). Ladders and upper stacks. Catalog Chains (max 3), Library Closes Ranks, and Toppling Charred Shelves. Paper-Bird Loft with the Catalogue and Scouting Slips. Flight-from-the-Flames fire front. Grand Door and Book-Carved Pillars thresholds |
| W4 | Reference sheets and LoRAs for Christian, Natalie and Wayward. Blender proxy rigs and pose-guide render script (headless). Per-direction keyframes, then in-betweens, cleanup, palette lock and consistency QA in CI. Aim overlays. 5 gun models and overlays. 8 enemy sheets. **Library** environment kit (stacks, tables, ladders, burned wing). The Tree/Castle kit follows in M2 |
| W5 | HUD (HP/Stamina/Focus/Valor/round tally, crosshair with bloom, hit markers, ammo/heat, mode indicator). Purchase prompts. Results screen. Hub placeholder |
| W6 | Valor tables. Spoil/Lamp/Font costs. Gun stats and Handling curves (§10.9–10.10). Item rarity/affix table v1. Warden Rank 1–10 unlocks. Save system |
| W7 | Hit SFX kit. Dominion Armory and Arc Repeater gun sounds (all layers). Magic projectile sounds. Orc horn. **Library motif** (pages, low strings). Wayward bark set (20 jokes) |
| W8 | Lore bible extraction (Appendix B expanded). Codex v1 with book quotations. Quote library for barks and loading screens |
| W9 | Test plan. Headless "round sim" for difficulty curves. Perf benchmark at 40 enemies |
| W10 | Action map schema + default KB+M (combat modes, Q radial) and Xbox/PS bindings (trigger ranged) (§22.2–22.3). Gun aim assist and magic acquisition cones. Rebinding with conflict handling. Device hot-swap + glyph service. Soft lock-on + melee magnetism. Deadzones/response curves. Vibration patterns. Focus navigation for HUD and menus. Input unit tests |

**Dependencies:** W0's engine core gates everyone (other workstreams start on headless logic and data meanwhile). W10's action layer gates W1 and W5. W4's pipeline gates W1/W2's sprite integration (use placeholder capsules until then). W6 data feeds W3's door costs. W8 reviews all player-facing text.

---

## 26. Changelog v0.6: Gameplay Systems Changed (for engineering)

Source: the lore review (`reviews/lore-review.md`: all P0 items and the P1 items compatible with Tiny Tim's requests), CEO rulings, and the input/audio consistency fixes. Each item names the system to update. The `src/` paths refer to the current engine repo (`/workspace/barbelo-horde`).

| # | System | Change | Engine impact |
|---|---|---|---|
| 1 | **Input: Jump** (§22.2–22.3) | New `jump` action: **Space** / **A·✕**. Short hop (about 1m), downward strike on Light in the air, and jumping widens gun bloom | Add `jump` to `src/engine/input/actions.ts`, plus a jump state and air attack in the player controller and animation state machine |
| 2 | **Input: Dodge** | Dodge moves from Space to **Left Alt** on KB+M (double-tap direction is optional). It stays **B·○** on controller. The Alt+mouse ability alternates are removed | Rebind `dodge` in `actions.ts`. Suppress Alt's default browser behaviour in gameplay |
| 3 | **Input: Interact** | One Interact action for buying, picking up, **repairing barricades, the Font, the Scouting Slip, revives, finishers and ripostes**: **E** (alt F) / **X·□**. **Hold to confirm (0.4s) for every purchase and repair.** On controller, a tap is still Light attack except at a finisher/riposte prompt. Not available while aiming | Move pad `interact` from A to X with hold/tap disambiguation. Route repair, Font and Scouting Slip through Interact. Update glyph prompts |
| 4 | **Input: Codex** | Codex key **J → B** on KB+M (J stays the alternate Light attack). On controller: **View/Select tap = Codex** (Touchpad on PlayStation), hold = Map. The companion radial moves to **D-pad → hold** | Rebind in `actions.ts` and update menu prompts |
| 5 | **Resource naming** | Natalie's resource is **Radiance** everywhere ("Aether" removed) | Rename any `aether` identifiers or strings |
| 6 | **Storm-Tempering Font** (§10.5) | Interact-hold to pay. **Tier III relight step:** a 3s channel (no attack, block or dodge) during which 4 enemies spawn around the Font. Release or being downed cancels it with a full refund. In the Library the Font moves to **Ember-Rain Hollow**, never the Speaking Book chamber | New channel state, a spawn-director hook (4 spawns at the Font), and refund logic. Move the Font placement in Library data |
| 7 | **Audio / VO / subtitles** (§20) | No VO yet: **every line gets a silent placeholder clip named after its line ID** (`vo/<line_id>.ogg`), with silence sized to the text. **Subtitles are mandatory** (always on), with adjustable size and background | Asset script that generates silent clips from `content/writing/*.json` IDs. Subtitle renderer with no off toggle. Settings for size and background |
| 8 | **Library layout** (§11.1) | **The run starts in the Burned Wing Threshold**, with the Bronze Doors behind the player as the extraction point. There are **8 doors**, re-sequenced: Theological Stacks 750, Paper-Bird Loft 1,000, Central Reading Hall 1,000, Extinct Kingdoms 1,250, Banquet Hall 1,250 (only from the Central Reading Hall), Open Stacks 1,500 (from Extinct Kingdoms), Ember-Rain Hollow 2,000 + Catalogue Slip, and Sky-Machine Wreck 2,500. The Speaking Book chamber is a **quiet sanctum** (opens during intermissions only, no enemy pathing, nothing sold). Exits: the **Grand Door** (Arena 2) and the **Book-Carved Pillars** (Arena 3). **Cage Fourteen is removed from the arena** | Rebuild the Library door/zone/threshold data, navmesh flags, the spawn-threshold map, extraction placement and the sanctum's no-path area |
| 9 | **Hub** (§13.1) | **Cage Fourteen and Archivist Salome now live in the Threshold Archive hub** (codex vignettes, Walter's PERSON choice). The mid-run rare vendor is now the **Witness-Copy Desk** (nameless custodian, 2× price) in Ember-Rain Hollow | Move the vendor entity. New hub vignette interactable |
| 10 | **Vision Pool removed** | Replaced by the **Scouting Slip** (500 Valor, hold Interact at the Paper-Bird Loft desk, **once per round**), which names the next special round | Delete the Vision Pool interactable. Add the Scouting Slip purchase and a UI toast |
| 11 | **Enemies: factions** (§8) | **Orc hordes are kept** on every map. A **parallel Library faction, the Soul's Servants** (they answer the Ship-wrecked Soul `[B1 ch32]`), is added: **Hooded Servant** (its robe feeds smoke to nearby servants unless shredded), **Hook-Blade Elite** (guard break, targets record objects), **Shadow-Chain Binder** (silences casts, escape by moving toward it), **Bead-Thrower** (fake hazards, stomp to clear). The Library splits each round's budget about 50/50 between the factions, with alternating leads | New enemy archetypes and behaviour trees. Spawn director faction split for the Library |
| 12 | **Enemy tweaks** | Orc Banner-Dragger: **buff-cleanse aura** (was +speed). Cultist Rite: **douse a circle** by holding Interact while carrying water (a carryable pail from barrels and hoses). Echo: detected through **imperative barks + wrong-way shadows** (no magic reveal) | Aura effect swap, a douse interactable, and an Echo shadow-direction render flag |
| 13 | **Boss: Masked Eight** (§9.2) | Moved to the **Open Stacks**. 8 masks (hare, bull, plus the invented owl, wolf, ram, serpent, raven, boar) with **pincer AI**. **At 50% shared HP a sky-machine crashes** and starts the fire front mid-fight | Matches `MASKS` in `src/game/data/enemies.ts`. Add pincer flank logic and the 50% crash event that triggers the fire front |
| 14 | **Boss → titan: Storm Leviathan** | The Storm Serpent becomes a **neutral titan event** that attacks the biggest crowd of any faction. The swallow sub-arena stays | Target selection by crowd density across factions |
| 15 | **Christian** (§5.1) | Ultimate renamed **Hold the Narrow Passage** (same effect, no duo trigger). **Devour the Spell** also eats friendly casts within 4m. **Summon Strike** fails if he was hit in the last 0.5s or is below 25% HP. The cheat-death becomes a **last-stand lunge** (no revive) | Ability data and conditions. Last-stand state replaces the revive |
| 16 | **Wayward Prince** (§5.2) | The perfect parry against magic is a **choice**: **Turn Aside** (mercy, default, aimable, fills Mercy, protects allies) or **Send Back** (wrath, hold parry: hits the caster, fills Wrath, −20% attack speed for 1s and 5% HP). **Consumed** (after 5s at max Wrath, or 3 Send Backs within 10s) is self-defeating (returned spells splash companions, no Valor gain, companions −15% damage). Disarm riposte. Capstones: *Lowered Blade* / *The Blow That Was Struck*. The Remembered Road also blocks teleports and folds. The Crescent turns bolts aside instead of reflecting them | Parry branch on hold, a deflect-aim vector, Consumed side effects and a road anti-teleport volume |
| 17 | **Natalie** (§5.3) | **Thread of Blue Light**: 1.2/s precise bolt that **severs revealed bindings and tethers**, with a charged single seeking thread (replaces 4/s bolts and the paint-3 volley). Adds a **short sword** (Reader's Edge string) and the **Strike the Line** finisher. Heavier cast costs. **Fire in the Hand self-burn** (4% HP within 3m of hide/wing enemies). The Lothen Circle reveals bindings. **Until My Dying Breath is a rally** (+30% damage, fear/charm/voice immunity, instant companion revive, no reveal). Reader branch: **Hears the Meter Fail** (Echo tell). Health 105 | New projectile, a binding-sever interaction, sword move set, finisher, ult effect swap, and Radiance cost table |
| 18 | **Bard-prophet** (§6) | Reworked to an **arcane swordsman**: Words (Heat fire-line, Lightning-on-Blade, Plate ward) plus speed bursts. Projectile **Lightning Down the Blade** (chains to 1), with **Word of Heat** as alt-fire. Library ultimate: shelves close ranks and catalog chains bind 2. The lute is an emote. The Bard's Lute Wonder is replaced by **The Word of Heat** | New kit data and VFX. Remove lute combat |
| 19 | **Duo Strike** (§7) | Christian + Natalie "Raise Their Lights" becomes **Reveal + Conceal** (6s party stealth, line reveal, bonus damage to revealed weak points). No damage beam | Duo effect swap |
| 20 | **§23 fixes** | **Sparrow removed** as loot and cosmetic (the Wonder becomes *Bard's Blue Cloth*, the cosmetic becomes *Silver-Bird Embroidery*). **Collapsing Shelves removed**: it becomes **The Library Closes Ranks** (seals a corridor for 8s, no crush) in the intact Library, and **Toppling Charred Shelves** (crush) only in the Burned Wing. Catalog Chains trap binds max 3. No guns in the Crown Chamber | Loot-table and cosmetic edits. Two trap types replace one |
| 21 | **Firearm placement** (§10.9) | The Library's Dominion Armory moves to the **Sky-Machine Wreck** (2,500), and the Arc Repeater forward rack to the **Open Stacks** (1,500). The Tree's Rail-Lance moves to the **Blue Door armory** | Rack placement data |
| 22 | **Heroes: Aseel / Walter / Edmund** | Aseel is **Steward**. Walter is the **adult** Walter, his recruitment needs the hub PERSON choice, and no UI or bark calls him a weapon. Edmund (the mechanic) is distinct from the non-playable medieval "Edmund of the Eastern Line" | Strings, the trial condition, and a hub vignette flag |
| 23 | **Apex arena** (§11.4) | Reframed as a **breach of Hell into Barbelo** (the pool is in Hell `[B2 ch36]`) | Naming and codex only |
| 24 | **Map Secret** (§17.2) | Caiaphas's strip has **five** names (adds Aseel, "though he did not know whether she breathed" `[B1 ch14]`) | Codex/secret data |

**Binding authority:** **§22 of this doc is authoritative** for all default bindings. `/workspace/barbelo-horde/docs/bindings.md` (with `src/engine/input/actions.ts` and `src/game/command.ts`) already matches items 1–4 for Jump, Dodge, Interact and the KB+M Codex. **The engine has to catch up** on these §22 bindings that are missing or different in `bindings.md`:

| §22 binding | KB+M | Controller | Status in `bindings.md` |
|---|---|---|---|
| Weapon radial | Q (hold) | D-pad ↑ (hold) | Missing (only the Q tap quick-swap and D-pad ↑ cycle are listed) |
| Ultimate alternate | 1 + 2 together | n/a | Missing (only T) |
| Companion command radial | C (hold) | D-pad → (hold) | Missing |
| Ping / marker | Z | RB double-tap (optional, off by default) | Missing |
| Consumable belt | 3 / 4 / 5 / 6 (four keys) | D-pad → cycle, D-pad ↓ use | Only "Consumable 1" on 3 and D-pad ↓ |
| Codex | B | View/Select tap (Touchpad tap) | Controller binding missing |
| Map | M | View/Select hold (Touchpad hold) | Listed as View/Touchpad **tap**, so change it to hold |

Once the engine is updated, regenerate `bindings.md` from `defaultBindings()` so the tests keep the doc and the code in agreement.

---

## 27. Changelog v0.8: Endless Horde, HUD Counters & Leaderboards (for engineering)

Direction from Tiny Tim (Oct 4, 2026): **horde mode is endless, like *Call of Duty Zombies*.** This section overrides any earlier text that implies a last round, a demo cap or a round ceiling.

### 27.1 Endless rounds
| # | Change | Rule (build values are `[TUNING]`) |
|---|---|---|
| 1 | **No final round** | The run ends only when you die or when you choose to **extract at the Bronze Doors**. The old 12-round demo cap is gone. |
| 2 | **HUD round label** | The HUD shows just **"Round N"**. The intermission countdown ("Round 2 in 6") was removed because it read as "round 1 of 6". |
| 3 | **Enemy count** | `10 + 5r + 0.12r²` up to round 60, then +4 per round more on top of that, forever. |
| 4 | **Bodies on the floor** | The only hard cap is a soft performance cap of **44 enemies alive at once** (`min(14 + 2r, 44)`). The rest of the round queues at the thresholds. |
| 5 | **Enemy HP** | +10% a round to round 10, then **×1.1 a round** with no ceiling (CoD-style). |
| 6 | **Enemy damage** | +3.5% a round to round 10, then +9% of base a round with **no cap** (the old ×3.0 cap is removed). |
| 7 | **Enemy speed** | Unchanged through round 10, then rises forever but slowly: `1 + 0.15·log₂(1 + (r−10)/10)`, which gives ×1.15 at round 20, ×1.35 at 50 and ×1.50 at 100. |
| 8 | **Elite share** | 2% per round to round 10, then it rises toward (never reaching) 75%. |
| 9 | **Brute mix** | The Orc Brute's weight in the orc mix grows by +0.12 a round after round 10, with no ceiling. |
| 10 | **The Masked Eight recur** | They return every 10th round, harder each time. The 1st (round 10) is a test at 60% HP and 80% damage, arriving four at a time. Each later return adds +15% HP and +10% damage on top of the round curve, and announces itself ("The Masked Eight return (3rd time)"). Hound Night stays on the other 5th rounds. |
| 11 | **Extraction** | Stays **optional**: a way to cash out at the Bronze Doors after boss and special rounds (+25% XP and Silver). |
| 12 | **Rewards scale with the round reached** | XP is still the sum of 60 × each round reached, Silver ≈ 40·r^1.3 and item level is 5 + 2r. **New: a record bonus** for beating your best round, paying +40 × round XP and +60 Silver for each new round. |
| 13 | **Stability** | `hpMult` clamps its exponent so values stay finite doubles. A bot test plays rounds 50–51, 60–61 and 100–101 and checks for no NaN or overflow, a bounded horde and projectile count, and the step time. |

### 27.2 HUD counters
- **Enemies remaining this round:** the round's total minus kills, *including enemies that have not spawned yet*.
- **Run kills:** total kills this run, shown on the HUD and on the results screen.

### 27.3 Local leaderboards
- Persistent leaderboards are saved **in the profile** (local only; there is no server yet).
- There are three boards: **highest round**, **total kills** and **score**.
- Each entry records the date, hero, difficulty, round, kills, score and outcome.
- The board can show all heroes combined or be filtered to one hero.
- The **top 20** entries are kept per board.
- You can view the boards on the **Leaderboard** board in the Threshold Archive and on the results screen. A new personal best is highlighted.
- **Score** is `kills × 10 + Σ(100 × each round survived) + 25 × best combo`, ×1.25 on extraction, times the difficulty factor (Pilgrim 0.75, Warden 1, Vigil 1.15, Legend 1.5).
- **Ready for online boards later.** Each entry is a flat, versioned, serialisable record carrying `id` (unique), `v` (schema version), `profileId`, `build`, `seed`, `mode` (`'horde'`), `arena` and a `submitted: false` flag. A future server can take these entries unchanged and validate them by replaying the seed. Nothing is uploaded in this build.

## 28. Changelog v0.9: Release Gap-Closing (for engineering)

Direction from Tiny Tim (Oct 4, 2026): **everything is fully implemented before release.** This section records what changed while closing the remaining gaps. Values are `[TUNING]` unless noted.

### 28.1 Input: the 1 + 2 chord
- **Bug:** on KB+M, pressing 1 and 2 "together" cast Ability 1 first, because the two keys never land on the same frame, and then the Ultimate.
- **Fix:** an ability key now waits up to **90 ms** (or until it is released) for its partner. If the partner arrives in time, the chord casts **only the Ultimate**. Otherwise the ability is sent as soon as the key is released or the window ends. T (the main Ultimate key) and controller input are not delayed.

### 28.2 Natalie balance (CEO-approved)
**Problem:** Natalie reached a median round of 6.5 with the skilled bot, against about 10 for the other heroes. The CEO approved a change.
**Shipped:**
- **HP 105 → 120.** This supersedes §5.3's 105.
- **Radiance Ward:** casting the Lothen Circle absorbs the next 45 damage. The ward decays at 2 per second.
- **Overload costs 2% HP and never takes her below 50% health** (was 5% with no floor).
- **Reader's Step:** Force Shove grants 0.35 s of iframes.

**Result:** the skilled bot's mean round went from 6.3 to 9.8, with 5 of 6 seeds reaching round 10, on par with the other heroes. A tested back-hop on Force Shove lowered her rounds and was dropped. The full sweep is in `docs/playtest-report.md`. `[TUNING]`

### 28.3 AI companions (§7, now built)
| Rule | Build value |
|---|---|
| Slots | 1 at Warden Rank 2, 2 at Rank 12. Pick them at the Bronze Doors from heroes you have unlocked. The hero you play is skipped. The picks are saved in the profile. |
| Kit | The hero's light string, a heavy on every third swing and **one ability**, never an ultimate. The abilities: Christian, Anchor slam · Wayward, Jest (a taunt) · Natalie, Lothen Circle · Edmund, Field Repair · Bard, Hidden Plate · Aseel, Wardens Hold · Kayfa, Relay pulse · Stone, Lamp of Absences · Amara, Count the Exits · Walter, Fold. 14 s cooldown. |
| Level and gear | HP gets +2% and damage +3% per Mastery level, times the HP and damage multipliers from their **own equipped gear**. Damage also scales +8% per round, standing in for the Font upgrades a player buys. |
| Commands (radial) | **Follow · Hold Position · Focus Target** (your ping, your lock-on, or the enemy under the crosshair) **· Defend Barricade** (the nearest window; they repair it between attackers) **· Regroup** (sprint back, then Follow). |
| AI priority | Self-preserve (roll out of a red telegraph aimed at them) → obey the command → protect the player (enemies winding up on you score 0.35×) → priority targets (Cultist Invokers, Orc archers, couriers, bead-throwers, 0.5×) → nearest. |
| Enemy side | Enemies go for whichever is nearer, the player or a companion, with companions scoring 1.35× their distance so the player is preferred. The choice is held for 1.5 s, and a taunt draws them at 0.3×. Enemy shots can hit a companion that is in the way. Solo runs are byte-for-byte unchanged, because the targeting code never touches the RNG. |
| Down and revive | At 0 HP they are **downed for 30 s**. **Hold Interact for 3 s** beside them to revive them at 50%. A bleed-out returns next round at 50%. Natalie's *Until My Dying Breath* revives every downed companion instantly. |
| Shared heals | Christian's *Shared Bread*: health pickups also heal companions for 30%. The Shared-Bread Lamp spreads 25%. Wayward's Grief fills when companions are hurt, and **Consumed** drops their damage by 15%. |
| Reward balance | Each companion gives −10% XP and Silver and +10% enemies a round. A solo run, once a slot is open, earns the **Lone Vigil** +25%. Companions earn **50% Mastery XP**. |
| Duo Strikes (Rank 12) | You and a companion hit the same staggered or knocked-down target within **1 s**. Once per 20 s. **Raise Their Lights** (Christian + Natalie): the party is hidden for 6 s and a line ahead is revealed, including Map Secret glyphs; there is no damage beam. **Stand by My Chronology** (Wayward + Bard): a double strike. **The Eastern Lamp** (Aseel + Kayfa): pulls enemies in and stuns them. **Strike the Bindings** (Natalie + Aseel): severs bindings and tethers, with heavy damage to servants. Other pairs have no Duo Strike, as in the books. |
| HUD | Each companion's name, health and order (or a "DOWN n s" bleed-out timer) shows at the left. There is a health bar over each companion and a REVIVE prompt over a downed one. |
| Not built | Echo Night (the mimic Echoes) is a special round that is not in this build yet. Companions do not use guns. |

### 28.4 Omens and Hardcore (§16, now built)
- **Tier I (Warden Rank 15):** the six §16 Omens with their listed rewards. The bonuses **stack additively** (for example Hardcore plus No Bread Shared gives ×1.55) and multiply run XP, Silver and the leaderboard score. Leaderboard entries record the Omens taken.
- **Effects as built:**
  - *The Lamp Is Failing*: your Lamps' perks switch off for the last 5 s of every minute.
  - *Endless Brethren*: +25% to each round's Orc share.
  - *The Forgetting*: the map key does nothing.
  - *Masks in the Stacks*: 12% of servant spawns before round 7 become Masked Servants.
  - *No Bread Shared*: health drops fall 50%.
  - *Hardcore Pilgrim*: the Pack is lost if you die, and kept if you extract. It is strictly opt-in, and default play still keeps everything.
- **Tier II (Rank 45) `[INVENTED]`:** the doc names the tier but not its contents. In this build, ***The Lamp Has Failed*** darkens the Lamps for 10 s (+20%), ***More and More Arriving*** adds +50% Orcs (+25%) and ***Not a Crumb Shared*** cuts health drops by 75% (+30%). A Tier II Omen replaces its Tier I form.
  - **Renamed (voice pass, `aed788e`):** *The Lamp Has Failed* replaces *The Lamp Is Failing II*, *More and More Arriving* replaces *Endless Brethren II* (from "there are more and more arriving" `[B1 ch14]`), and *Not a Crumb Shared* replaces *No Bread Shared II*. The IDs (`lamp_failing_2`, `endless_brethren_2`, `no_bread_2`) and effects are unchanged.
- **Where:** an **Omens** tab at the Bronze Doors, saved in the profile and gated by Rank. The HUD shows a tag such as "Hardcore · Omens 2 · ×1.55".

### 28.5 Map Secrets in the Library (§17.2, partly built)
- **Restoration by Dispersed Word:**
  - **Start:** a paper bird circles the reading table in the Central Reading Hall. Hold Interact there to read its citation.
  - **The trail:** each citation names where the next hidden slip lies. There are seven slips, in the Theological Stacks, Paper-Bird Loft, Extinct Kingdoms, Banquet Hall, Open Stacks, Ember-Rain Hollow and Sky-Machine Wreck. Each slip needs its door open, so the trail lasts a whole run. Each slip pays 150 Valor.
  - **Markers:** the HUD shows the current citation, and a pulsing ring marks the slip.
  - **The defend round:** lay the seven slips on the table *between rounds*. The next round is a **Flight from the Flames** round: a fire front sweeps the hall, and every third melee host inside the hall goes for the table. The table has 600 HP, +15% per round reached, and the HUD shows its health. Hook-Blades tear at it 1.5× faster.
  - **Completion:** if the table stands when the round ends, the secret is complete. It pays 2,000 Valor, unlocks the Bard-prophet's **"The Dispersed Word"** skin and a codex entry, and adds **Catalog Chains** to the Paper-Bird Catalogue for good. If the table burns, the secret is lost for that run.
  - `[INVENTED]` The slip locations, the citation texts, the 600 HP and the hosts going for the table are build choices. §17.2 gives only the outline.
- **Caiaphas's Strip (Library part):**
  - **Where:** under the low statue in the Extinct Kingdoms. It can only be seen and lifted while revealed, by Salt of Witness or a Raise Their Lights line.
  - **Reward:** the *Caiaphas's Strip* codex entry.
  - **Not yet built:** the Legendary needs a strip on *every* map, and maps 2 and 3 do not exist yet.

### 28.6 Weekly Pilgrimage and Commissions (§13, §14 Rank 20, now built)
- **Weekly Pilgrimage:**
  - **What it is:** one seeded run per ISO week, posted on Parliament's Notice Board in a **Weekly Pilgrimage** tab. Every Warden gets the same seed, the same **two Tier I Omens** (never Hardcore) and Vigil difficulty.
  - **How to play it:** choose a hero on the board, and the run goes through the Bronze Doors with those fixed settings. Companions come too.
  - **Rewards:** the board keeps the week's best round and attempt count. The first time you reach **round 10** that week, the contract pays **1,500 Silver and 4,000 XP**. The Omen bonus applies as usual.
  - **Contract names** (`src/game/meta/pilgrimage.ts`, voice pass `aed788e`): *The Black Dust Road*, *The Eastern Footpath*, *Rain on Buried Coals*, *The Wrong Century*, *The Charred Spears*, *The Doors at Your Back*, *The Cold Current* and *The Silent Hall*. They replace *The Road of Ash*, *The Pilgrim Steps*, *The Ember Vigil*, *The Long Copy*, *The Burning Shelf*, *The Watch of the Doors*, *The Rain of Coals* and *The Silent Stacks*, in that order.
  - `[INVENTED]` The contract names, the goal and the reward sizes are build choices.
- **Commissions (Marketplace Tier 3):**
  - **Where:** a **Commissions** tab at the Copy Hall Exchange.
  - **How it works:** order a slot at a set rarity: Rare 1,500, Epic 4,000 or Legendary 9,000 Silver. A Legendary is always a unique, so you can only order it for a slot that has one. You can have at most two orders at once.
  - **Delivery:** each banked run counts down, and the item lands in your stash after **3 runs**, at exactly the slot and rarity you ordered. The results screen lists deliveries.
  - `[TUNING]` The fees.

### 28.7 The Half-Moon Palm-Cut (unique relic, now active)
A **perfect dodge** within **4 m** of an active companion makes you and every companion in that radius **invulnerable for 3 s**. It is gated by the perfect dodge's own 8 s cooldown. With no companion nearby, the relic does nothing.

### 28.8 Deeper skill nodes (§14.5)
Each hero's tree now has **talents**: nodes that change how the hero plays, not just a number. Each talent replaces a stat node in the same position, keeping a smaller stat bonus, so existing saves keep their node ids.
- **Christian:**
  - *Last Stand* (existing).
  - *Isaiah's Coal*: perfect parries set the attacker burning for 3 s.
- **Wayward Prince:**
  - *Read the Strike*: a perfect dodge refills 40 stamina and 15 Grief.
  - *Curtain Call*: finishers leave you untouchable for 1.5 s.
- **Natalie:**
  - *Wide Lothen*: the Lothen Circle lasts 9 s.
  - *Footnote*: perfect parries reveal and bind the attacker for 3 s.
- **Edmund:**
  - *Rivet Shock*: finishers stagger everything within 3.5 m.
  - *Overtime*: each barricade repair heals 3%.
- **Recruits (Tier 3 kit node):**
  - **Bard-prophet:** *Rally of the Realm*. Finishers heal companions 10% and you 4%.
  - **Aseel:** *Crystal Ward*. Perfect parries raise a 25-point ward.
  - **Kayfa:** *Overcharge*. A perfect dodge charges 20 resource.
  - **Stone:** *The Second Telling*. Revealed kills heal 3%.
  - **Amara:** *Smoke Step*. A perfect dodge gives 2 s of stealth.
  - **Walter:** *Unfold*. A perfect dodge throws back enemies within 3 m.
- `[INVENTED]` Every talent here is a build choice, and the numbers are `[TUNING]`.

### 28.9 Recruitment set pieces: Aseel and Walter (§6)
- **Aseel's Last Stand (Rank 16):** a real set piece now replaces the "hold 5 rounds" proxy.
  - **Starting it:** at the Bronze Doors, set *Run* to "Aseel's Last Stand (trial)".
  - **The waves:** the run opens with three rounds of an **eleven-sword Orc line** marching on a **basalt ledge** (a 3.5 m ring) in the Burned Wing:
    1. Eleven Grunts abreast.
    2. Grunts with Shieldbearers and Spearmen.
    3. The same line with an elite at its centre.
  - **The rule:** if you are off the ledge for more than 5 s in a wave, the line breaks the trial, and the run goes on as a normal run.
  - **Success:** survive the third wave and Aseel is recruited when the run banks (+1,500 Valor).
  - `[INVENTED]` The wave makeup and numbers. The scene is inspired by B2 ch40 and is not a story beat.
- **Walter (Rank 30):** the trial now needs the **real Library Map Secret** (*Restoration by Dispersed Word*, §28.5), then the PERSON choice at Cage Fourteen.
  - Round 20 still stands in for the Map Secrets of the two arenas that are not built yet, and the trial text says so.
  - No UI calls him a weapon.

### 28.10 Recruit parity: Amara, Kayfa and Stone (§6)
Bot playtests had these three behind the rest. Skilled bots, 6 seeds each, capped at 10 rounds, mean round reached:

| Hero | Before | After | Change |
|---|---|---|---|
| Amara | 7.5 | 10.2 | HP 100 → 140, takes 70% damage |
| Kayfa | 7.2 | 9.7 | HP 110 → 135, takes 80% damage |
| Stone | 7.7 | 9.7 | HP 120 → 135, takes 85% damage |

- The kits are unchanged. The damage-taken multiplier is `RECRUIT_TUNE` in `src/game/recruits.ts`, applied with the other recruit defences.
- Ranged enemies (Orc Archers above all) did most of the damage, so the fix is survivability, not more damage.
- Bot fix found on the way: with only one or two enemies left, the bot no longer back-pedals at low health. It used to kite a lone Cultist Invoker forever (Amara, seed 1017). This was the bot, not the game.

## Appendix A: Tuning Tables (initial)

**Door costs:** 750 / 1,000 / 1,250 / 1,500 / 2,000 / 2,500. Signature doors also need a mechanic.
**Spoils:** 250–1,750. **Guns:** 1,250–3,500 (ammo 600–1,750). **Catalogue:** 950. **Font:** 5,000 / 10,000 / 15,000, re-temper 2,500. **Lamps:** 1,500–3,000. **Pilgrim Spark:** 1,000.
**Valor income target:** about 1,500–2,500 per round by round 10, enough to open a door *or* buy a Lamp each round, but not both.

| Round | Enemies | MaxAlive | HP mult | Dmg mult |
|---|---|---|---|---|
| 1 | 15 | 16 | 1.00 | 1.00 |
| 5 | 38 | 24 | 1.48 | 1.20 |
| 10 | 72 | 34 | 2.08 | 1.45 |
| 15 | 112 | 40 | 2.92 | 1.70 |
| 20 | 158 | 40 | 4.09 | 1.95 |
| 30 | 268 | 40 | 8.05 | 2.45 |

---

## Appendix B: Lore Reference (from the books)

**Sources:** Book 1, *The Storm of the Worlds* (`B1`), and Book 2, *The Dreadful King of Hell* (`B2`), from the series *The Banner of the Broken Cross* by Joseph Leo Hickey III.

### B.1 Worlds & places
| Name | Summary | Cite |
|---|---|---|
| **Storm of the Worlds** | A shoreless sea between created worlds. Its lightning opens doors and dreamers cross it in sleep | B1 Prologue, ch3 |
| **Barbelo** | A merged realm of eternal war between the Eighth King's forces and those who follow the angels. Endless library, desert, rainforest | B1 ch2, ch6–15; B2 ch10–15 |
| **The Magical Tree** | A luminous tree outside the castle that induces sleep and shields sleepers. Ruth's crypt lies beneath it | B1 ch6 |
| **The Remembered Castle** | A copy of Wayward's father's home "remembered by someone who hated him." Frozen ball, shifting corridors, Crown chamber | B1 ch6 |
| **Library of Barbelo** | Endless stacks, paper birds, the speaking book and pool, a banquet hall, a burned wing, the Bronze Doors | B1 ch7–8, ch12, ch15, ch31–32; B2 ch12, ch15 |
| **Pilgrim Road / relay station** | Red stone, silver rain channels, a black-stone station with carved names | B2 ch10–12 |
| **Dominion Earth** | Earth under the Dominion of the Broken Cross: Ontario, New York, labor camps, the monument to Peter | B1 ch1; B2 |
| **The Eternal City** | A hidden refuge in the Brazilian rainforest under the Great Lothen. Parliament, wardens, forbidden library | B1 ch7; B2 ch2, ch5, ch8, ch15, ch40 |
| **Medieval England (1010 AD)** | King Charles's Alliance after the War of the Consuming Fire. The Binding of the Tormentor | B1 ch1–4 |
| **Modern Earth / London 1992** | Walter's world. St. Jude's, the red vestry door | B2 ch13–14, ch38–39 |

### B.2 Characters used
| Character | Game role | Cite |
|---|---|---|
| Christian Ehrlichman | Starter: Warrior/Anchor | B1 ch1–2, ch4, ch6–11; B2 |
| Natalie Gabler | Starter: Mage | B1 ch1, ch3–4, ch7; B2 |
| Wayward Prince | Starter: Duelist | B1 ch1, ch4, ch6–7, ch12, ch15, ch24–26, ch36–39; B2 ch3, ch40 |
| Bard-prophet | Unlock: Arcane Bard | B1 Prologue, ch1, ch4–5, ch12, ch15, ch17, ch27, ch31–33 |
| Aseel | Unlock: Warden | B1 ch8, ch14; B2 ch2, ch8, ch10–12, ch40 |
| Kayfa (he/him; the "herself" in B2 ch20 is a manuscript typo) | Unlock: Lamp-Engineer | B2 ch2, ch7–8, ch40 |
| Stone | Unlock: Revealer | B2 ch23–25 |
| Edmund | Unlock: Repair Bruiser | B1 ch5, ch13 |
| Amara | Unlock: Infiltrator (extrapolated) | B2 ch3, ch40 |
| Walter World-Bender | Unlock: Space-bender | B2 ch13–14, ch16, ch27, ch39 |
| Paimon / the Dreadful King / Eighth King | Antagonist (never killed, only driven back) | B1 ch1–2, ch9, ch14; B2 Prologue, ch39–40 |
| Ship-wrecked Soul | Paimon's guise. Projection boss | B1 ch3, ch6, ch8, ch12, ch15, ch32; B2 ch10–12, ch27, ch39 |
| The Scourge | Paimon's Hell-form. Apex boss | B1 ch4; B2 ch39–40 |
| Caiaphas | Peter's archivist, quietly resisting. Secret/codex NPC | B1 ch14; B2 ch1, ch30 |
| Archivist Salome | Hub NPC in the Threshold Archive (city side of the Bronze Doors) | B2 ch15 |
| Peter | Possessed host. Not a boss | B1 ch7, ch9, ch14; B2 ch1 |
| Ruth | Codex/vignette only | B1 ch4–7, ch12 |

### B.3 Magic & artifacts
| Item | Rule from the books | Game use |
|---|---|---|
| Sword of Isaiah | Summoned. Flame. Feeds on hostile magic. Flame shortens when concentration breaks | Christian's signature |
| The Father's Sword | Breaks or deflects spells at a cost. Holds a "remembered road" | Wayward's signature |
| Natalie's blue light | Books answer it. Force, fire, seeing light | Natalie's kit |
| Portable Lothen | Hides people from hostile perception for minutes. Failing crystal, warning shriek | Natalie's ability, Lamp perks |
| Great Lothen | Protects the Eternal City by bending sight and magic away | Hub centerpiece |
| Pilgrim Spark | Three uses: reveals a false boundary or fixes a return path | Consumable |
| Stone's blue lamp | Reveals absences and bindings | Stone's kit, weak-point system |
| Aseel's purple cross & silver orb | Steadies attention. Measures wounds, communicates | Aseel's kit |
| Walter's stone dagger | Cuts relations, and the cutter is wounded too | Walter's kit, Wonder weapon |
| Crown of King David | Shattered into fragments that still "recognize one another" (seven notes) | Map Secret (knowledge, not power) |
| Binding of the Tormentor amulet | Prison-vessel for the demon. Stolen and joined | Codex. Story object only |
| Ritual of Fire and Water | Fire calls the Storm's lightning and water gives it a shore | Storm-Tempering Font |

### B.4 Book-faithful enemy notes
- Servants "are not bodies. Strike the bindings" (B2 ch23), which is the basis of the weak-point design.
- The wraith's armor broke "because the wraith had placed no body inside the joint" (B2 ch27), the basis of the boss weak-point reveal.
- Orc armor "carried no common history" (B2 ch40), the basis of sprite variety from mixed-era armor pieces.
