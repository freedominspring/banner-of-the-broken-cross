# Working guide for coding agents

Use this checklist for a scoped change on a public clone or developer source export. Start with [Contributing](../CONTRIBUTING.md) and the [architecture map](development.md). This guide contains no local deployment configuration.

## Before editing

- Read the request, nearby code and relevant tests. Check `git status --short`, `git branch --show-current` and `git rev-parse HEAD` if this is a clone. Keep unrelated work intact. If using an extracted copy, identify the version from `VERSION` and `SOURCE-RELEASE.json`.
- Establish a failing example with a fixed seed or a synthetic profile. Keep the same resolution, rendering backend, player count, difficulty and input method across comparisons. Record whether a problem affects the shared simulation, one renderer or one host.
- Edit canonical files. Generated output is disposable and can contain thousands of unchanged assets. Do not stage `dist/`, dependencies, Gradle caches, native runtimes, installers, APKs, local logs or test profiles. Avoid broad line-ending rewrites, especially under `assets/`.

## Choose the smallest useful test

Run `npm run test:public` first, then `npm test -- --no-file-parallelism` followed on the same line by the files in the appropriate row.

| Change | Start here | Include these tests under `tests/` |
| --- | --- | --- |
| Enemy routes, barricades, crowds | `src/game/horde-tower.ts`, `src/game/horde-pursuit.ts` | `horde-pursuit.test.ts`, `combat-spawn-03314.test.ts` |
| Damage, line of fire, campaign | `src/game/guns.ts`, `src/game/projectiles.ts`, `src/game/campaign-sim.ts` | `campaign-terrain.test.ts`, `combat-spawn-03314.test.ts` |
| Save rules, receipts and bank | `src/game/meta/save.ts`, `gameplay-inventory.ts` in the same folder | `save-combat-03314.test.ts`, `save-slots.test.ts`, `horde-receipt-integration.test.ts` |
| Archive menus and profile transfer | `src/game/hub/`, `src/game/ui/` | `character-profile-menus.test.ts`, `profile-export-dom.test.ts`, `profile-recovery-03314.test.ts` |
| Sprites, rendering, voice | `src/engine/render/`, `src/engine/voice.ts` | `sprite-warm-03314.test.ts`, `graphics.test.ts`, `voice-engine.test.ts` |
| Controls and platform boundaries | `src/engine/input/`, `desktop-native/`, `android/app/` | `settings-input-dom.test.ts`, `native-recovery-03314.test.ts`, `native-android-input.test.ts`, `android-storage.test.ts` |

For example, run the routing pair from the root.

```sh
npm test -- --no-file-parallelism tests/horde-pursuit.test.ts tests/combat-spawn-03314.test.ts
```

Some menu suites launch a browser. For platform work, follow the [Windows](windows-development.md) or [Android](android-development.md) guide. A successful type check, a working APK signature and a hardware playthrough answer different questions.

## Invariants worth testing

- Seeded simulation advances at fixed steps. Avoid changes to random-number consumption, entity iteration order, damage timing or co-op ownership as side effects of a performance patch. Test both players and flags that disable firearms.
- A finished run pays once, including after retry. A failed reversible purchase leaves the prior balances intact. Verify an existing save still loads and a large profile survives export and import. Never use real player data in a fixture.
- Changing detail or leaving a scene must invalidate stale asynchronous work. A texture read or audio callback from an old scene must not mutate the next one.
- Both platforms should use the same shared content and version. Preserve the installed identity, signing chain and saves. Use test identities and disposable profiles for development. Publishing a tag, signing an official release and updating an installed copy are separate actions requiring maintainer authorization.

## Finish

Run `npx tsc --noEmit` and `git diff --check` where applicable. Check the diff for changed assets and local identifiers. Summarize the cause, files touched, exact commands, observed results, outstanding checks and rollback point. Include a short reproduction for the next person. Follow the [version workflow](../CONTRIBUTING.md) only when preparing a versioned commit.
