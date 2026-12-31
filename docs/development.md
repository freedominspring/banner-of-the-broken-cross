# Developer map and troubleshooting

[First run](../CONTRIBUTING.md) · [Coding agents](agent-guide.md) · [Windows](windows-development.md) · [Android](android-development.md)

## Trace one frame

1. [src/main.ts](../src/main.ts) initializes audio and menus, chooses the Archive or campaign map and starts a match. Each screen transition has a token. A late import must not reopen a discarded screen.
2. [src/game/client.ts](../src/game/client.ts) prepares required art and audio, connects the player's profile to the match, samples input and drives the frame. Check [input bindings](bindings.md) and [input code](../src/engine/input) for keyboard, mouse and controller interactions. Keep edge-triggered actions distinct from held controls.
3. [src/engine/loop.ts](../src/engine/loop.ts) defines the 60 Hz simulation step and five-step catch-up limit. [Sim](../src/game/sim.ts) owns gameplay decisions. [HordeTowerSim](../src/game/horde-tower.ts) and [CampaignSim](../src/game/campaign-sim.ts) extend it. [Entity storage](../src/engine/ecs.ts) and [grid queries](../src/engine/grid.ts) are shared. Resolve a collision or reward in simulation so every camera sees the same outcome.
4. The client drains events into audio, effects, progression and the HUD. [GameplayInventory](../src/game/meta/gameplay-inventory.ts) groups rewards by profile per simulation tick. Check [recipients](../src/game/meta/reward-recipients.ts) before changing who owns a drop or payout.
5. The client renders each view through [renderer.ts](../src/engine/render/renderer.ts). The [sprite library](../src/engine/render/sprites.ts) resolves body, pose, equipment and facing per view. The Storm leviathan uses the 3D model pipeline. [HUD](../src/game/ui/hud.ts) draws screen information. [Voice](../src/engine/voice.ts) manages cues independently of visual frame pacing.
6. Windows presents the game through [desktop-native](../desktop-native) and [the Rust launcher](../src-tauri). Android hosts the same built game through [the Android app](../android/app). If an issue reproduces on both, test the shared game first. Investigate the host boundary when browser play and installed play differ.

## Follow a feature

| Task | Files and related reading |
| --- | --- |
| Change a Horde wave | [Enemy definitions and compositionFor](../src/game/data/enemies.ts), [tower rules](horde-tower.md), [pursuit](../src/game/horde-pursuit.ts). Test stairs, a damaged barricade, a new breach and a repair with narrow and wide enemies. |
| Change a mission | [Campaign entry](../src/game/campaign.ts), [story](../src/game/campaign-story.ts), [scene cells](campaign-scene-cells.md), [Mission One](mission-one-expansion.md), [Two](mission-two-expansion.md) and [Three](mission-three-expansion.md). Test both a new mission and checkpoint resume. |
| Change a weapon | [Guns](../src/game/guns.ts), [projectiles](../src/game/projectiles.ts), [actor motion](../src/game/render/model-motion.ts). Exercise terrain, nearest-hit ties, reloading, co-op and intercepted shots. |
| Change a shop or menu | [Archive](../src/game/hub/hub.ts), [stations](../src/game/hub/stations.ts), [inventory UI](../src/game/ui/character-inventory.ts), [transaction handling](../src/game/ui/menu-save.ts). Check button focus, Back, both controllers and a rejected write. |
| Change art or dialogue | [Sprite contract](sprite-manifest-spec.md), [motion and resolution](sprite-motion-and-resolution.md), [3D library](3d-characters.md), [audio](audio-integration.md), [voices](voice-production.md). Review licenses, metadata and integrity checks before committing regenerated assets. |

## Protect saves

[save.ts](../src/game/meta/save.ts) loads and migrates profiles. At v0.33.14 the authoritative browser record is `barbelo.save-slots.v1` with three slots and profile schema 4. The active profile is mirrored to `barbelo.profile` for compatibility. Resolve the original profile by its ID before writing, even when a different slot is now selected. A missing or ambiguous owner must fail safely.

When editing progression, trace [mode inventory](../src/game/meta/mode-inventory.ts), [rewards](../src/game/meta/rewards.ts) and [run receipts](../src/game/horde-run-receipt.ts). Older receipts can omit recap detail. Retain the identity and settlement fields needed to prevent a duplicate payout. Preserve the separation between character Silver, profile Gold and temporary run Valor.

Use an injected in-memory store for unit tests. Throw on the canonical write, retry it twice and check that the final reward is credited once. For UI changes, verify refusal to leave on a failed settlement and successful retry. Test a full `BARBELO1` text export, import preview, wrong-slot refusal and restoration from the destination slot's backup. That text contains the player's data. Keep it private. Platform-specific persistence goes through [Android storage](../src/engine/android-storage.ts) and [Windows migration](../desktop-native/migration.cjs).

## Diagnose an enemy-spawn hitch

Start a new disposable browser profile and open `/?autoplay&god&nointro&seed=7`. Keep the window in focus and begin recording before enemies enter. After the game appears, run this in the browser developer console. The example samples the existing diagnostics into a local array for about ten seconds without changing simulation state.

```js
const frames = []
const game = window.__game
const start = performance.now()
function observe(now) {
  if (!game || game !== window.__game) return
  const {frameMs, ticks, spawns, stepMs, drawMs, hud, uploads} = game.perf
  frames.push({t: Math.round(now - start), frameMs, ticks, spawns, stepMs, drawMs, hud, uploads})
  if (now - start < 10000) requestAnimationFrame(observe)
  else console.table(frames.filter(f => f.spawns || f.uploads || f.frameMs > 33).slice(0, 40))
}
requestAnimationFrame(observe)
```

The observer samples the latest completed counters. Consecutive callbacks can see the same counters at a frame cap. Use a performance trace or native presentation timing for frame percentiles. `frameMs` is the previous interval. Compare a long interval with the work just before it. `stepMs` includes simulation catch-up. `drawMs` includes frame preparation and HUD, so adding `hud` again double counts it. GPU execution and actual display intervals require separate measurements.

- A spike with `uploads` on first appearance suggests a cold texture. Inspect `game.sprites.stats` and compare the first and second encounter. Check sprite detail, layers and the intermission budget before changing resolution.
- A spike with multiple ticks merits a CPU trace of pursuit, spawn placement, projectile queries and save writes. Compare one kill with a group kill using the same synthetic profile size.
- With few uploads and short CPU work, check GPU time, native presentation, device temperature, power mode and memory pressure. Preserve the first frame, median, 95th percentile, worst gap and number above 33 and 50 ms. Compare the same seed, resolution, renderer, view count, cap and hardware. Identify software rendering explicitly.

### Reproduce a navigation stall

Run the seed 7 simulations on their own from the project root. Each hero plays up to 12 simulated minutes. The optional trace logs simulation time, round, phase, hitstop and elapsed wall time every 600 steps.

```powershell
$env:BANNER_BOT_TRACE = '1'
npx vitest run tests/bot.test.ts --no-file-parallelism -t 'christian: plays'
npx vitest run tests/bot.test.ts --no-file-parallelism -t 'wayward: plays'
npx vitest run tests/bot.test.ts --no-file-parallelism -t 'natalie: plays'
Remove-Item Env:BANNER_BOT_TRACE
npx vitest run tests/combat-spawn-03314.test.ts tests/horde-pursuit.test.ts --no-file-parallelism
```

The bot uses the base simulation. It exercises the shared flow field but omits tower floors, drawing, saves and device input. In the old Christian run, a single field build near 52 seconds queued over 93,000 entries for a 108 by 108 grid. Check `FlowField.build` in `src/engine/grid.ts` when a trace stops advancing. Compare new costs at the precision of the stored distances. Two paths can differ as doubles while rounding to exactly the same Float32 cost. Queuing both can multiply work across open rooms. Keep the test that rejects identical cell and stored cost pairs.

If you change the walkable map, reset the relevant flow timer and invalidate the affected tower pursuit data, including inactive floors. Test changing a barrier with a stationary player. Compare a cold first encounter with the next wave on each target before drawing conclusions about frame rate.

## Handoff and rollback

Keep a release record of the public commit, annotated tag, game revision, version code, source and asset manifests, signer fingerprint and SHA-256 for each delivery. The public source's `SOURCE-RELEASE.json` refers to the originating game revision. Use the public tag and its peeled Git commit to retrieve the published tree. The two identifiers can differ.

To inspect a previous release without modifying the active checkout, start from a Git clone.

```sh
git fetch --tags
git worktree add --detach ../banner-review-v0.33.13 v0.33.13
cd ../banner-review-v0.33.13
git lfs pull
npm ci
```

Use a separate browser profile and native test root for the older version. Do not load a newer production save into it. Ship corrections as a new release with a higher Android version code. The Windows Setup archive and portable archive must each carry matching source. Keep the matching signed APK in the Setup bundle as well. Verify file digests, extraction, fresh launch, upgrade, optional source, a separate installation and uninstall against disposable data before publication. Check the public downloads while signed out.
