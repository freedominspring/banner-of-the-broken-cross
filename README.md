# Banner of the Broken Cross

**v0.33.15 · Windows, Android and browser alpha**

[Get the game](https://github.com/freedominspring/banner-of-the-broken-cross/releases/tag/v0.33.15) · [Patch notes](CHANGELOG.md) · [Developer guide](docs/development.md) · [Coding agents](docs/agent-guide.md) · [Contributing](CONTRIBUTING.md) · [Sharing terms](COPYRIGHT-AND-SHARING.txt)

Play through three story missions or defend the Library of Barbelo in endless Horde mode. The game shares a TypeScript and WebGL2 engine across Windows and Android.

## Read the novels

[Download all three Word editions and read the sharing terms](novels/README.md). Joseph Leo Hickey III retains copyright. You may share complete, unchanged copies for free with attribution. The novels have separate terms from the game.

## Downloads

Export your profile before updating. Choose the signed Android APK, native Windows Setup ZIP, portable itch.io ZIP or browser ZIP. Each Windows ZIP is split into two parts. Follow the [release instructions](https://github.com/freedominspring/banner-of-the-broken-cross/releases/tag/v0.33.15) to join and check one complete ZIP before extracting it. Both include the full source and expanded Blender library. GitHub’s automatic source downloads may contain an LFS pointer.

For browser play, extract the browser ZIP and follow `START-HERE.txt`. Browser saves belong to that browser profile and local address. Use profile export and import when moving between editions.

## Work on the game

Start with the [developer handoff](HANDOFF.md) for project setup, test commands, release provenance and the remaining frame timing investigation.

Start with [Contributing](CONTRIBUTING.md) for the first local run and [the code map](docs/development.md) for gameplay, saves, performance and debugging. [Coding agents](docs/agent-guide.md) have a short checklist with tests by change. See [Windows development](docs/windows-development.md) or [Android development](docs/android-development.md) for the native targets.

In a fresh clone with Node.js 24, Git and Git LFS installed, run these commands from the repository root. The dependency installation configures local version hooks. A production build also needs FFmpeg and FFprobe.

```sh
git lfs pull
npm ci
npm run test:public
npm run dev
```

This public snapshot is based on game revision 655b5461a0f2364a0204443c357aac54f5ddece5. It omits private operator records and uses portable authoring paths. The historical model archive checks against v0.14.0 require the original development history. Building the game does not require that tag.

## Playing the game

An action game with an endless Library of Barbelo horde mode and a story-driven campaign, from *The Banner of the Broken Cross*. World characters use custom animated sprites on a TypeScript + WebGL2 engine, with the full Blender model library preserved for future use. It ships for web and desktop (Windows: native Direct3D11 presentation, Electron offscreen runtime, stable Tauri installer/launcher). Current release: [VERSION](VERSION). See [sprite restoration](docs/sprite-restoration.md), the [3D archive catalogue](docs/3d-model-archive.md) and [native desktop / OBS guide](docs/native-desktop.md).

The editable Blender cast, skeletal animation pipeline, equipment and rebuild instructions are documented in [docs/3d-characters.md](docs/3d-characters.md).

Combat uses relaxed low weapon guards outside danger and a ready stance near enemies, with planted-foot strikes, visible wind-up/follow-through and fast impact reactions. Equipped melee weapons select matching skeletal motion; firearm carry remains separate. Existing attack-hit sounds were verified in actual playback and are unchanged.

Campaign uses a compact edge HUD; its small minimap appears when navigating to an objective. Long dialogue pages with the same Continue button without skipping the story. Open **M / controller View** for the full map, dialogue, character progress and recent-notice journal; use keyboard arrows or controller D-pad to scroll it. Quest actions award run-local **Valor** alongside XP (twice base XP, 25% on replay); enemy kills retain their existing Valor reward without a second payout. Valor remains distinct from character Silver and profile Gold.

Horde rounds advance automatically: six seconds before round one, then 22 seconds after each cleared round. No bell, objective, or treasure discovery is required. Campaign's objective cards, gold routes, arrows and target highlights do not appear in Horde. Its nine floors, purchasable doors, optional contracts/secrets, rewards and shared character progression remain. The full map still shows ordinary library landmarks. Stair travel pauses only the remaining countdown, resuming it at either landing without resetting it.

Start at **Press Start** (controller Start/A or keyboard Enter/Space), then choose **New Game**, **Load Game**, or **Options**. After selecting a save slot, choose **Horde Mode** to enter the existing Threshold Archive or **Campaign Mode** to open the two-book chapter map. Missions 01–03 are playable in sequence. Mission 01 begins with the Storm of Worlds prologue. Missions 04–80 stay visible and locked while in development. Settings, intro replay and credits are in Options.

Strict release numbering and Git checkpoint instructions: [docs/versioning.md](docs/versioning.md). Changes are recorded in [CHANGELOG.md](CHANGELOG.md).

### Graphics and performance

Open **Options → Settings → Graphics**, or **P → Settings → Graphics** during play. Settings apply live and persist across launches. Render resolution is a pixel budget (Native through 3840 × 2160), fitted to the current window without stretching; it does not change the monitor's display mode or resize the desktop window. Render scale adjusts that budget from 50% to 150%. Menus, subtitles and HUD stay at native resolution. Fullscreen uses the actual desktop window in the EXE and the browser Fullscreen API on the web; browser Escape leaves fullscreen, while P/Backspace continue to own the game menus. Browser/controller fullscreen can be refused without a click/keyboard activation; the menu explains the failure. Fullscreen is deliberately not forced on startup.

Choose the **Performance** preset for 65% scale, four lights and half-density decorative effects, **Balanced** for 85% scale/eight lights, **Quality** for the original 100% scale/sixteen lights, or **Ultra** for 125% scale/enhanced filtering. Presets leave the resolution budget, frame limit and accessibility settings alone. Retro filtering gives crisp nearest-neighbour pixels; Smooth keeps the original mipmapped painted detail; High adds up to 8× anisotropy when supported. None substitutes artwork, drops animation poses or changes equipment, physics, XP or currency. Lower scale/light/effect settings reduce GPU work; filtering alone does not reduce the artwork's memory footprint. Reset graphics also resets effects density. Optional 30/60/120 FPS limits bound rendering to conserve resources without changing the simulation timestep. Show FPS works in both game modes and the Archive.

The v0.21.0 audit retained original default quality. A warmed, stationary 640 × 360 software-WebGL comparison (45 measured frames, seed 7, paused simulation) reduced submitted Horde geometry from approximately 290,027 to 209,546 vertices and Campaign tavern geometry from 20,481 to 15,434; warmed uniform-location calls fell from 61 to zero per view. Four Horde camera checks skipped 29–56% of static geometry with byte-identical framebuffer pixels compared with the unculled reference. Measured frame intervals were 819→808 ms (Horde) and 103→97 ms (tavern): these are software-GPU diagnostics, **not a reliable or substantial hardware-FPS claim**. Culling trades more small draws for fewer invisible triangles. Unchanged dynamic geometry no longer rebuilds/uploads every frame, lamps outside their influence skip expensive calculations, and leaving a mode releases old GPU resources. Giant floors and animated storm waves have conservative culling bounds; scripted dynamic scenes remain live.

Reproduce the diagnostics with `node scripts/graphics-benchmark.mjs <production-url>` and `node scripts/graphics-smoke.mjs <production-url>`. GPU/browser checks use disposable Playwright contexts, never the player's saves.

Mission One's expanded route and balance rules are in [docs/mission-one-expansion.md](docs/mission-one-expansion.md). Optional discoveries use green map squares; the current objective stays gold. Three choices grant one of two item rewards per attempt; replay to choose the other. Campaign actions immediately level the active story hero using their existing Horde progression.

Open **I** for Character Inventory, **O** for Spellbook / Combat Moves, or **L** for Player Profile in either mode and in the Archive. **P** opens/closes gameplay menus; **Backspace** goes back. Escape is reserved for native fullscreen/pointer-lock exit and never navigates the game. Controller Start opens/closes Pause; B goes back. Only one gameplay overlay owns input at a time; opening a map, nested page or co-op picker cannot leave another Pause panel underneath it.

Character Inventory includes equipment, Spellbook, Combat Moves, Character Level / Training, Skills and Purse / Shop. Player Profile separately shows profile level, Gold, shared inventory, Wardens’ Arts and unlocks. Storage is unlimited. New loot belongs to the earning character; old unowned/Archive shared gear remains compatible. Enemy kills always award character **Silver** (a bounded random distribution, at least one coin). Exchange Silver into profile-wide **Gold** at 1:1; Gold preserves the former shared balance and Archive prices. Campaign shops trade in Silver; Archive shops and shared Wardens’ Arts use Gold. Selling essential story keepsakes asks for confirmation and identifies the mission to replay for replacement.

**Who owns what?** The Player Profile owns Gold, profile-shared gear, reserve belt supplies, Battle-Dust, Storm Glass, Wardens’ Arts, unlocks and campaign records. Each character separately owns their Silver, earned gear, equipped loadout, Mastery XP/level, attributes, Pilgrim Marks, skills and spell/combat-move loadout. Playing the same character in either mode uses those same possessions; switching characters does not transfer them. Item owner labels are separate from hero-attunement restrictions. The Archive Kit Chest is a combined ledger with owner labels, not an entirely shared stash. Separate player profiles do not share currencies or items.

**Exchange Silver → Gold:** open **I → Purse / Shop** for the active character, or **L → Ownership & Currency** and choose the source character. Select **Convert 10** or **Convert all**. **1 Silver = 1 Gold, no fee**: Christian spending 10 of his 35 Silver leaves Christian with 25 Silver and adds 10 Gold to this profile; Natalie’s Silver is unchanged. The receipt shows both resulting balances and saves immediately. This is one-way: there is no Gold-to-Silver exchange or character-owned gear transfer. Keep Silver for campaign merchants/the Horde quartermaster. Those vendors pay character Silver for sales; Archive vendors/auctions pay profile Gold even for character-owned gear. **Valor is match-only**, used for in-world purchases, not persistent Silver/Gold and not exchangeable.

Character Level is the existing **Mastery** track (maximum 30); Profile Level is the existing **Warden Rank** track (maximum 60). Earned XP advances the active character and the profile together. Mastery requires `500 + 180 × (level − 1)` XP per level and is capped at `min(30, 5 + floor(Warden Rank / 2))`; raising profile rank raises that cap. Warden Rank requires `800 + 220 × (rank − 1) + 6 × (rank − 1)²` XP. Each character level grants one attribute point and one Pilgrim Mark; a new character starts with one Mark. Attribute points buy Vitality (+8% health), Arcana (+10 Focus / +15 Radiance capacity), Might (+5% damage), or Agility (+4% movement speed). Marks buy character skill-tree nodes or committed combat techniques; profile-wide Wardens’ Arts cost Gold. Skill tiers retain rank gates 3/8/18/30/40 and prerequisite checks. These are the original two progression tracks, not duplicate new levels.

Horde XP banks at match end, not between waves: cleared rounds, kills, optional discoveries/contracts, record bonuses, difficulty, extraction and companion/omen modifiers affect rewards. Campaign actions and kills award XP immediately to the character acting in the scene; previously rewarded milestones pay 25% XP and objective Valor on replay. Character switching retains each character’s own progress and equipment. Valor is run-local combat/purchase currency, not Silver or Gold; it is earned by combat and campaign quest actions and funds in-world doors/weapons/upgrades. Perfect mode applies to kills for 30 seconds and pays its existing bonus. Battle-Dust and Storm Glass remain profile crafting materials for the Archive forge.

Spellbook keeps each hero’s own two spells and school; assignment swaps their primary/alternate controls without duplicating spells, refilling resources or changing cooldowns. School damage grows by 0.75% per character level above level 1, reaching +21.75% at level 30, before other existing modifiers. Hero abilities and ultimates remain available. Combat Moves preserves all native combos and offers one active committed technique: Heavy unlocks at character level 3 for 1 Mark (+12% damage / +4 stamina); combo techniques unlock at level 5 for 2 Marks (+15% damage / +6 stamina). Purchase does not auto-equip, and insufficient stamina uses the original attack. Ownership does not stack bonuses. Upgrades save immediately and apply in both modes; each split-screen player uses their own profile and character loadout.

Natalie's four friends follow the Lothen's **7 m** concealment circle. **Xbox RB + hold X** (keyboard **Block + E/F**) switches its light; attacks expose the party briefly. Blue-lit shelters refill charge. Exposed friends raise patrol suspicion, which can summon one finite search party. Charge does not drain during story dialogue or the placed reading scene.

Version backups use Git's shared history plus a single rolling bundle. Release files with identical content are hard linked into a shared content store, so unchanged browser assets occupy disk space once. Run `npm run backup:verify` to check stored releases, `npm run backup:restore -- v0.4.6` to reconstruct one, or `npm run backup:clone -- backups/recovered-source` to restore committed source history from the bundle.

- **Design doc:** [`docs/horde-mode-design-doc.md`](docs/horde-mode-design-doc.md) (v0.9; the master copy lives in `../game-design/`)
- **Campaign design:** [`docs/campaign-mode-design-doc.md`](docs/campaign-mode-design-doc.md) with the complete source dialogue ledger in [`docs/campaign-dialogue-ledger.md`](docs/campaign-dialogue-ledger.md)
- **Feature checklist:** `docs/feature-checklist.md`
- **Playtest and tuning:** `docs/playtest-report.md`

At the end of a Campaign mission/attempt or a Horde match (death, Exit Match, or Quit), the summary lists the exact character and profile levels gained. One rising chime plays per character level, with a distinct lower chime per profile level. Before retrying or leaving, required training walks through every participating character with unspent attribute points, including story-switched heroes, rewarded companions and Player 2. Each attribute choice saves immediately; Back/P/controller B/Start cannot skip remaining points. Pilgrim Marks remain optional to spend. This never interrupts Horde between waves, grants XP twice, or changes level caps. Closing the application retains unspent points in the existing save.

## Run it
```bash
npm install
npm run dev                  # http://127.0.0.1:5173/ (live dev server)
npm run build && npm run preview   # production build at http://127.0.0.1:4173/
```

**URL flags:**
- `?nointro` skips the intro cinematic.
- `?rs=0.5` sets the render scale, for slow or software GL.
- `?autoplay&hero=natalie` starts a run straight away.

**Controls:** mouse and keyboard or a controller (rebind them in Settings). P pauses, Backspace goes back, B opens the Codex and M opens the map; I/O/L open character Inventory/Spellbook/Profile. During a run, connect a second controller and press A to join: Player 2 chooses an existing non-active profile (or creates one) and an already-unlocked character, then receives a split-screen camera and independent combat controls. Disconnecting hands that companion back to the AI in Horde; authored Campaign companion rules stay separate. Player 2's character/profile pages are linked from Pause.

## Desktop (Tauri v2)
```bash
export PATH=$HOME/.cargo/bin:$PATH     # Rust ≥ 1.90; on Debian you also need libwebkit2gtk-4.1-dev and friends
npm run tauri:dev                      # desktop window against the dev server
npm run tauri:build:deb                # release bundle under src-tauri/target/release/bundle/deb/
./src-tauri/target/release/barbelo-horde   # or run the binary directly
```
`src-tauri/target/` is gitignored.

### Windows release installer

The browser and desktop builds are produced from the same source and the same Vite build. On Windows, install Rust ≥ 1.90, Visual Studio 2022 C++ Build Tools with the Windows SDK, WebView2 (for the fallback launcher), and NSIS (`makensis.exe`). `npm install` obtains the pinned Electron runtime:

```powershell
npm run release:windows
```

This creates a versioned release under `releases/` containing the native Direct3D desktop runtime with its stable Tauri launcher, the browser build, and a combined `.exe` installer. The installer offers these component choices:

- Desktop version only: installs the native Direct3D game and its stable launcher.
- Browser version only: installs the static web build and its local browser launcher.
- Both versions: installs both components.

The release script is the standard path for future Windows updates, so both targets are rebuilt from the same commit and release number. The browser launcher uses the Windows Python launcher (`py`) or `python` if available and opens the installed web build in the default browser.

`npm run release:windows` also checks the installed desktop version through the Windows uninstall registry. If an older desktop copy is present, it runs the matching release installer and verifies the registry version. Use `npm run update:windows` to repeat that patch check when a matching `releases/vVERSION/desktop/desktop-version-installer.exe` already exists.

## Tests
```bash
npx vitest run --exclude tests/bot.test.ts --exclude tests/sim.test.ts   # fast suite
npx vitest run tests/bot.test.ts tests/sim.test.ts                         # long sims
node scripts/smoke.mjs --url http://127.0.0.1:4173/                        # Playwright smoke (needs a preview server)
node scripts/menu-progression-smoke.mjs http://127.0.0.1:5178/             # live menus/loadouts (needs Vite source server)
npm run licenses                                                            # third-party licence audit
PLAYTEST=1 PLAYTEST_SEEDS=4 npx vitest run tests/playtest/                 # bot playtests (slow; see docs/playtest-report.md)
```

**Screenshot scripts:**
- `scripts/hero-shots.mjs`
- `scripts/enemy-shots.mjs <out> <url> masked_eight:hare,orc_brute`
- `scripts/feature-shots.mjs`

## Saves
There are three autosave slots in `localStorage` (the Tauri webview uses its own storage). Existing profiles appear in Slot 1 automatically, with their inventories, progression and leaderboards intact. Replacing an occupied slot asks for confirmation and keeps its previous complete profile under Load Game → Previous Saves; restoring swaps the current and previous save. Export/import at Salome's Desk still supports existing BARBELO1 codes and applies to the selected slot. The original `barbelo.profile` key remains the active autosave for compatibility.

Player 2 profiles are written to their selected slot without changing Player 1's active slot. Co-op progress is banked to the joining profile at the end of the run; loot remains owned by Player 1's run.

The run stays active between horde rounds. When the hero dies, or when **Exit Match** is chosen from the pause menu, the game opens a Two Towers-inspired match summary showing kill types, finishers, perfect parries and Valor awarded. Run loot has unlimited carry capacity and can be sold from the main Archive exchange when the market unlocks.
