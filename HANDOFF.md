# Developer handoff

## v0.33.15 native Windows and Android handoff

Use the [release downloads](https://github.com/freedominspring/banner-of-the-broken-cross/releases/tag/v0.33.15) for the managed Windows installer, portable itch.io build, Android APK or browser ZIP. The annotated tag resolves to `cb0d1bd2b3dcd91d0bf5a6461beb33b7c3b82d96`. Native Windows ships the same corrections in the existing release. The platform list in the tagged source records the initial browser and Android publication. The `baseExport` object records v0.33.14 provenance.

### Start here

1. Develop on Windows for a full release. Follow [Windows development](docs/windows-development.md) for the launcher, Electron runtime, D3D11 presenter and installer. A browser build alone cannot qualify those components. Run `git lfs pull` before using the editable Blender library. Alternatively, both Windows distributions contain the expanded source ZIP. Preserve the [novel sharing terms](novels/README.md).
2. Use one frontend from the same tagged revision across all targets. Verify the embedded `build-version.json`, generated JavaScript and CSS, models, voices, UI sounds and license notices. Compare relative file names, sizes and SHA-256, allowing for platform-specific launchers, debug maps and license files. Inspect both native `resources/app/dist` and the separate browser payload. One version label cannot establish that the fixes shipped.
3. Follow [Android development](docs/android-development.md). This APK is `com.barbelo.horde.android.recovery`, version code `33015`, SHA-256 `fc807b908ab2b2d21b7339c3df937e6af0547d9eb75306454ee51f96a5410a48`. Verify the signer with the SDK against [the release identity](android/release-identity.json). Keep signing files and passwords out of Git and packages. For the next release, advance the version code, preserve the app ID and signer and use a normal upgrade. Never clear a player's data to resolve an installation conflict.
4. Exercise both a clean installation and an upgrade from the last release using throwaway profiles and dedicated test locations. Verify optional source extraction, separate installations, uninstall ownership and save retention. Keep the APK and full source in the setup distribution and the same source in the portable ZIP. Join split downloads in numeric order and compare the complete SHA-256 before testing.

### Regression map

- For inventory ownership and failed saves, start in `src/game/ui/character-transactions.ts` and `src/game/meta/`. Test player two, empty filters, Back navigation, failed purchases and sales, and separate campaign and Horde balances. Check `src/game/mission-two-rewards.ts` for replay credit.
- For finishers, inspect `src/game/data/hero-forms.ts` and `src/game/meta/combat-loadout.ts`. Compare Training with locked, learned and equipped states in a real run.
- For the results screen, check `src/game/battle-tally.ts` and `src/game/ui/results.ts`. Skipping animation must leave rewards and unspent points intact. Exercise reduced motion and two-player results.

The local Windows run covered 617 passing cases in 32 suites. The settings suite passed again on its own after a browser shutdown timeout. All 18 production menu checks passed. Both native Storm cases rendered the animated sea serpent with its original texture. The native test exceeded the eight-second exit grace period, then closed unaided. All 4,976 common files matched across the Windows payloads, browser download and APK. All 90 installer fixture checks and the isolated installer lifecycle passed. The original Android signing and browser release are unchanged. These checks do not establish sustained frame rate or a complete playthrough. Keep the earlier timing investigation below open.

## v0.33.15 gameplay and menu update

Read the [patch notes](CHANGELOG.md) and use the Git tag for the current source revision. The `baseExport` field in `SOURCE-RELEASE.json` preserves the earlier source export record. The native Windows packages and timing investigation below refer to v0.33.14.

For a quick check, open a disposable profile, visit the Archive and open Inventory. Select gear, switch filters, inspect an action and use Back to return to the grid. Try Christian’s Light → Heavy → Light in Training. Finish a Horde run and compare the hero meters with the kill summary. Skip once to reveal rewards and verify that the same press leaves the points unspent. Repeat with a second player and check that each spends from the correct purse.

Run `npm run test:public` and the targeted checks below. Browser tests require Playwright Chromium or the project's supported system browser.

```sh
npm test -- --no-file-parallelism tests/inventory-controller-dom.test.ts tests/character-profile-menus.test.ts tests/mode-inventory.test.ts tests/ownership.test.ts tests/combat-loadout.test.ts tests/ability-icons.test.ts tests/battle-tally.test.ts tests/results-tally-dom.test.ts tests/audio.test.ts
```

## v0.33.14 release record

This document records the state of the game at the Windows and Android release. Check [the current changelog](CHANGELOG.md) for later changes. The [immutable game tree](https://github.com/freedominspring/banner-of-the-broken-cross/tree/v0.33.14) and [release downloads](https://github.com/freedominspring/banner-of-the-broken-cross/releases/tag/v0.33.14) belong together. [Return to this guide on main](https://github.com/freedominspring/banner-of-the-broken-cross/blob/main/HANDOFF.md) after checking out the game tag. The novels and their separate sharing terms also live on main.

## First hour on the project

1. Start with [Contributing](CONTRIBUTING.md) for Node 24, Git LFS and the local development server. Use a short path without spaces for Android builds. Keep a fresh profile for each version you test.
2. Read the [architecture and debugging guide](docs/development.md) and [coding agent checklist](docs/agent-guide.md). The TypeScript game and WebGL renderer are shared. Follow the [Windows guide](docs/windows-development.md) for the desktop host and presentation path, or the [Android guide](docs/android-development.md) for the WebView, input bridge, build and signing.
3. Check your branch, working tree and requested scope. In a fresh Git clone, run the commands below from the root. For the extracted Windows source archive, start at `npm ci` and skip the Git commands. In an existing checkout, review custom hooks and local dependencies before running `npm ci` because it replaces `node_modules` and runs project setup. Use the local URL printed by Vite. Add `/?autoplay&god&nointro&seed=7` for a repeatable Horde session, or `/?hub&seed=7` for the Archive. Test the normal launch separately.

```sh
git status --short
git rev-parse HEAD
git lfs pull
git lfs fsck
git lfs ls-files
npm ci --include=dev --include=optional
npm run test:public
npm test -- --no-file-parallelism tests/bot.test.ts tests/combat-spawn-03314.test.ts tests/horde-pursuit.test.ts
npm run dev -- --host 127.0.0.1
```

The full development suite includes checks against historical private tags. Those tags are absent from a public clone. Start with the portable tests above. Report unavailable history separately from test failures. Never import private history to fix a missing fixture. The portable test suite passed with the locked dependency versions. The public validation used an isolated code copy and existing packages, so repeat dependency installation on your own clean machine.

## What changed and where to look

| Symptom | Trace these files | Regression to keep |
| --- | --- | --- |
| Enemy routes stall as rooms open | [Grid](src/engine/grid.ts), [simulation](src/game/sim.ts), [tower](src/game/horde-tower.ts), [pursuit](src/game/horde-pursuit.ts) | Compare route costs at stored Float32 precision. Never enqueue an identical cell and stored cost twice. Rebuild a stationary field when a door, stair or breach changes. |
| First appearance of a new enemy | [Client](src/game/client.ts), [sprites](src/engine/render/sprites.ts), [warmup tests](tests/sprite-warm-03314.test.ts) | Check cold and repeat encounters. Opening texture work has a six-upload and 32 MiB budget. Keep loading work bounded and cancel intermission work when combat starts. |
| Group kills interrupt play or duplicate payouts | [Inventory](src/game/meta/gameplay-inventory.ts), [save system](src/game/meta/save.ts), [reward tests](tests/save-combat-03314.test.ts) | Keep single-payment receipts through compaction. Deny a storage write, retry, reload and verify the resulting inventory once. |
| A failed load consumes supplies or loses progress | [Recovery tests](tests/profile-recovery-03314.test.ts), [native recovery](tests/native-recovery-03314.test.ts), [profile export](tests/profile-export-dom.test.ts) | Fail required artwork before entering the run. Verify belt, contract, streak and Continue. Deny a save and confirm closing is blocked until retry or recovery. |
| Campaign and co-op behavior | [Campaign](src/game/campaign-sim.ts), [radial menu](src/game/ui/radial.ts), [projectiles](tests/horde-projectiles.test.ts) | Check both Storm scenes for three animated Leviathans. Check intercepted arrows, five campaign versus seven Horde orders, both players after a floor change, and chapter Gold only after extraction. |

## First performance investigation for the next patch

Start with the Windows presentation delay and Android frame pacing. The shared simulation improved in the measured workloads. An occasional long opening frame and uneven native delivery remain unresolved.

- The seed 7 Christian bot previously exceeded 93,312 queue entries in a single 108 by 108 field near 52 simulated seconds. After the precision correction the same probe peaked at 6,089 and completed 720 simulated seconds. Christian, Wayward and Natalie each reached round nine in their individual tests. Use the optional `BANNER_BOT_TRACE` instructions in [the development guide](docs/development.md) to see time advance. This bot exercises the base simulation, so test the tower separately.
- For a CPU comparison, use Christian in god mode in `HordeTowerSim`. Prepare opening routes when available, set round 11 and call `startRound()`. Run 3,600 steps per seed at 1/60 second with the same neutral `emptyCommand()` input. Count each tick that drains at least one spawn event. Use seeds 71, 31, 87, 7, 123 and 19. Discard seed 71 from timing as warmup. Match spawn counts and peak population before comparing costs. With both versions peaking at 38 enemies, first-spawn p95 fell from 3.24–3.58 ms to 0.21–0.40 ms. Only five first spawns per pass were timed, so that percentile is the worst of five.
- For a Windows comparison, use the same GPU, display mode, focus, 60 FPS cap and graphics options. The sample used Intel Arc D3D11, low detail, a 460 × 270 internal surface and two 180-frame samples. Exclude runs that lose focus and report them separately. Keep the first second distinct from warmed play. Instrument `desktop-native/main.cjs` paint events and `desktop-native/presenter.cpp` alongside renderer submissions, GPU queries and the frame counters in the development guide. Separate fixture transitions and file writes from active gameplay when comparing callbacks.

| Measured signal | v0.33.13 | v0.33.14 |
| --- | ---: | ---: |
| Six visible enemies, game frame p95 after first second | 18.1 ms | 18.3 ms |
| 36 visible enemies, game frame p95 after first second | 18.1 ms | 18.2 ms |
| Median shared-texture paint interval after first second | 16.02 ms | 30.07 ms |
| p95 shared-texture paint interval after first second | 31.84 ms | 32.05 ms |

The v0.33.14 sample had one 125.5 ms opening gap with no intervening simulation step or counted texture upload. A partial older run had a 2,624.9 ms gap. The completed runs had different available memory. Paint intervals include the host and test transitions. These data cannot establish a display FPS improvement or its cause. Preserve the GPU fence until the shared texture can be released safely.

### Matched repeat and remaining questions

A second pair used the same two released runtimes on the same idle Windows host. Available memory was 3,297 and 3,223 MiB at startup. Both tests kept focus and all enemies were visible at every sampled visibility check. The full 180-frame intervals include the first second.

| Signal | v0.33.13 | v0.33.14 |
| --- | ---: | ---: |
| Six enemies, game frame p95 / worst | 18.0 / 18.8 ms | 18.2 / 21.4 ms |
| 36 enemies, game frame p95 / worst | 18.1 / 22.7 ms | 18.2 / 20.0 ms |
| Mean / median paint interval, whole capture | 16.67 / 16.43 ms | 16.73 / 16.49 ms |
| Paint p95 / worst, whole capture | 20.25 / 35.49 ms | 25.14 / 55.68 ms |
| Paint median / p95 after first second | 16.43 / 20.24 ms | 16.49 / 22.75 ms |

The earlier shift in median paint interval did not repeat. The worst paint gap on each build began about 24 ms after the first recorded paint. The game recorded zero frame gaps over 33 ms in these short runs. The longer startup gap and higher paint p95 on v0.33.14 still warrant investigation. Capture longer, alternating runs with a common timestamp for spawn events, texture uploads, simulation, the paint callback and actual presentation. Include slow machines, dense mixed enemy waves and a cold campaign start. Preserve setup and first-use outliers in the report.

The signed Android update was installed over 33013 on a Galaxy S25 Ultra. Package bytes and app data continuity were verified. Gameplay, thermal behavior, Bluetooth controller hotplug, resuming from background and Android frame times remain physical-device follow-ups. Use the same scene, settings and enemy counts as the desktop comparison. Report cold and warm p50, p95, p99 and worst frame separately.

## Build provenance and release safety

- The public game tag points to `6a7f1322976f1c2588944252e397b821ca254539`. The originating game revision in the export metadata is `655b5461a0f2364a0204443c357aac54f5ddece5`. Use the public tag for a checkout. The original identifier records provenance.
- Android uses `com.barbelo.horde.android.recovery`, version code 33014. Preserve identity and increment version code for a new update. The signing certificate SHA-256 is `9ecafb399946d792e8b63ea732198cb75114576a1a75c32ad2fdd5d52e835b1d`. No private keys, passwords or real saves belong in this repository or its packages. Use a separate test identity when production signing is unavailable.
- Both Windows ZIPs include the matching Windows and Android source with the Blender library expanded. The source ZIP SHA-256 is `573f2b1d1ecd99e5424ed081b71277d6875b9812b5df3ff21d3d500480e0c588`. The Setup ZIP also includes the signed APK. Follow the release page for Windows part reassembly and compare the joined files with [SHA256SUMS.txt](https://github.com/freedominspring/banner-of-the-broken-cross/releases/download/v0.33.14/SHA256SUMS.txt).
- Isolated Windows checks passed for both separate installs, uninstall of the second copy, the v0.33.13 to v0.33.14 upgrade with optional source selected, and uninstall of the upgraded copy. The upgrade retained the browser port. The preservation checks covered synthetic saves, an edited file, unrelated files and extracted source.
- Recheck fresh install, Upgrade, separate install, optional source, uninstall and rollback with synthetic saves and edited files. Keep original user files and data outside any installer ownership list. To investigate a regression, create a detached worktree from the earlier tag and a separate profile. Do not run an older build against a newer production profile.
- Before sending a patch, include the exact commit and version, reproduction steps, affected hosts, changed files, passing and failed checks, untested cases and rollback path. Keep release tags immutable and record hashes with each release. Avoid committing generated builds or duplicate assets.

The [novels](novels/README.md) carry the author's own copyright and sharing notice. Keep their terms separate from game and code licensing. Exclude private conversations, local machine information and device identifiers from public notes and embedded asset metadata.
