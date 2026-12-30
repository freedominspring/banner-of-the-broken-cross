# Spell sprites and Perfect streaks — v0.16.0

## Artwork and animation

All ten hero identities have a separate transparent atlas containing five individually illustrated effects: primary magic, alternate magic, ability one, ability two and ultimate. Each effect has six animation frames, for fifty effects and three hundred authored frames. Their shapes and motifs differ, rather than sharing a recolored particle burst. Examples include Christian's ember and stone magic, Natalie's woven blue Lothen, Edmund's magnetic clockwork, Bard Prophet's lightning and chained catalogues, and Walter's folded portals.

The built-in ChatGPT Images tool generated the original bitmap artwork. Full prompts are in `art-source/spell-fx/prompts.json`; generation receipts and original output paths are in `art-source/spell-fx/receipts.json`. The ten original RGBA images remain alongside those records. No original alpha is removed or replaced. `scripts/pack-spell-sprites.ps1` mechanically crops the fixed six-column/five-row grid, scales each cell consistently and adds transparent padding. Packed runtime atlases are in `assets/sprites/spells/` (768 × 640 pixels, 128-pixel cells).

`src/game/data/spell-visuals.ts` maps accepted casts to atlas rows and sizes. Casts play all six frames; moving cores and persistent hazards cycle the middle frames; impacts use the last three. Denied casts do not emit a false effect. Existing damage, resource costs, cooldowns and authored attack contact timing are unchanged. Player Two's existing companion kit is preserved, not silently replaced with a different combat system.

The dedicated billboard pass uses continuous premultiplied transparency, normal world depth, fog and a small emissive boost. It does not inherit the character sprite alpha-cutout shader. Effects stay centered, remain visible at the lowest particle setting, and are sorted separately for each split-screen camera. Ten small atlases decode on entry and upload to the GPU only when needed; owned textures are released when leaving a game. Existing character sprites, source models and their archive are unchanged.

## Perfect rules

- Reaching Perfect (tier III) starts a fixed **30 seconds of active gameplay**. Pausing does not spend the timer; normal hitstop uses the game's simulation clock.
- The kill that triggers Perfect retains its normal grade. Every subsequent kill credited to that same hero/participant during the window is Perfect, regardless of its ordinary technique grade.
- Perfect kills receive **50% additional kill Valor**, rounded after existing kill multipliers. Silver, loot, XP and non-kill rewards are not inflated by this bonus.
- Hits, ultimates and additional kills cannot shorten or refresh the window. A new window requires expiry and subsequently building up from below Perfect again.
- Timers and counters belong to each participant/hero. Switching heroes, joining, reconnecting or an AI companion's kills cannot overwrite Player One's streak.
- The compact HUD shows remaining seconds and the bonus. Kill confirmations and the end-of-match summary show Perfect kills and bonus Valor. Horde still advances rounds automatically and never shows a match summary between rounds.

## Enemy currency and ownership

The established economy remains **character Silver → profile Gold**, not duplicate Gold drops. Every enemy death guarantees at least one Silver from the existing weighted, round/elite-scaled distribution. It is credited immediately to the earning character, including enemies killed at a distance; it is not a pickup that can be lost off-screen. The existing exchange converts Silver to shared Gold.

Death becomes terminal before reward callbacks run, preventing double payouts. Damage sources retain their originating hero and co-op recipient; lingering fire keeps the owner of the effective burn rather than whichever character most recently touched the enemy. Campaign kill XP follows that same authoritative ownership. Delayed rewards must not move to Player One or a newly joined profile when Player Two disconnects or a companion slot is reused.

## Verification

Unit coverage includes all fifty cast mappings, atlas dimensions and alpha, denied casts, animation UVs, GPU texture lifecycle, fixed Perfect timing/scoring, currency distribution, one-time rewards, burn/projectile ownership and co-op isolation. Real-browser checks exercise actual spell decoding and the rendering pass, both split-screen cameras, HUD scaling and Horde/Campaign startup. Release verification also includes both installers and detected local components. See the dated release entry in `CHANGELOG.md` for the shipped version.

The v0.16.0 full suite passed 913 tests (13 existing opt-in tests skipped). The actual WebGL harness verified 300 cast frames, 200 loop samples and 150 impact samples, with all shader programs linked and no GL errors. Perfect HUD/results passed three display configurations. Roster QA retained all 90 identities, 3,080 equipment combinations, Archive, both playable missions and Storm staging without loading the archived 3D meshes. All 50 isolated NSIS upgrade checks passed. Reproduce visual QA with `node scripts/spell-smoke.mjs` against a stable production preview and `node tests/perfect-ui-smoke.mjs`.
