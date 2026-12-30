# Natural sprite presentation and texture detail — v0.24.0

This update retains the approved eight-view painted identities in both modes and
the Archive. It is not a conversion to live 3D characters. Authored 16/32-view
clips are now supported, but the artwork studies in `art-source/sprite-motion-study/`
are not selected runtime assets: the first Christian sheet lacked convincing
intermediate views, the second changed proportions, and Natalie's requested
intermediate sheet was rejected by the image service. Do not call duplicated
rows extra directions, interpolate ghosted faces/swords, or swap unreviewed art.

## Presentation

`sprite-motion.ts` smooths logical-to-visual facing across the angle seam with a
short response, and adds a capped three-degree acceleration/braking/strafe tilt.
Idle breathing changes height by at most 0.2 percent around the planted root;
talking uses a still smaller amount. The root and collision/aim coordinates do
not move. Equipment resolves its real registered anchors first, then receives
the same view-projected root transform as its owner. Never lean accessories
independently or resample motion for Player Two's camera.

Attack/block/charge aim is immediate and neutral, with unchanged authored
windup/contact/recovery and hitstop. Rolls, swimming, damage/death and scripted
gestures keep their authored presentation. Pause/freeze consumes/rebases
displacement without catch-up, and scene cuts/recycled actors reset neutral.
Physical-distance gait remains authoritative, including slopes and blocked feet.

`direction.ts` supports 8, 16 and 32 real authored views. `ManifestAnimation`
may specify `directionOrder`, independent of the character's default order, so
an eventual approved 16-view movement clip can coexist with 8-view combat.
Each camera/view-count has independent hysteresis; body anchors use the body's
view count even when a modular weapon has fewer source views. Denser support
does not by itself create additional artwork. Keep the all-roster eight-view
release checks until genuinely reviewed source artwork changes those assets.

## Actual image resolution

Settings > Graphics > Sprite resolution offers Lowest (25% width/height), Low
(50%) and Original (100%). Sprite filtering is a separate setting. Missing/new
resolution preferences default to Lowest, including existing settings from an
older release; explicit higher selections persist. Presets select appropriate
detail, but do not change sprite animation or combat mechanics.

The packer makes alpha-aware mechanical source variants plus matching clothing
masks under `assets/sprites/resolution/`. Original full-detail sources remain
unchanged. Each atlas retains its ORIGINAL virtual dimensions, frame rectangles,
pivots, world sizes, hands and UV coordinates; actual decoded/uploaded images are
smaller. Skin canvases operate at the actual chosen texture size, never expand
the low images back to full-resolution allocations. Reduced atlases use guarded
base-level sampling rather than cross-cell mip chains.

The index binds exact manifest/source/layout/generator/codec hashes and output
dimensions. Builds run `sprites:check`; after any relevant source/manifest change
run `sprites:pack` first. Unchanged variants are retained. Missing or corrupt
variants are an explicit error, never another person's body. A live detail
change stages four image decodes at a time while retaining current textures,
then swaps source getters and clears only derived skin/texture caches. Actor
identity, phase/gait, per-camera state, inventory and saved profiles survive.
Cancelled/stale transactions cannot replace the latest request or a disposed
scene; failure leaves the previous selected detail visible and reports it in
Graphics. Changing to Original temporarily needs both old and staged images in
memory, so avoid repeated upscale requests on memory-limited devices.

## Verification

Run the complete tests with strict directional/modular flags, plus
`scripts/sprite-resolution-smoke.mjs`, `scripts/graphics-smoke.mjs`, the
all-roster directional/modular GPU checks, Archive startup and native packaged
smoke tests. Inspect actual Lowest/Original silhouettes and equipped bodies,
moving/stopping/blocked feet, split-screen angles and native presentation.
Keep original source/3D archive hashes and real saves unchanged. This pass does
not claim native Android support or a hardware FPS guarantee.

Release QA: 1,866 full-suite tests passed (13 skipped), plus all 83 focused
motion/multiview/resolution tests. The real all-roster gate checked 90 identities,
358 directional movement clips, 4,480 modular-equipment GPU submissions and
independent co-op cameras with no pixel gaps or GL errors. Live Archive detail
switches preserved the exact identity, animation and paused frame. The gameplay
roster's unique decoded source-image pixel budget was 92.09 MiB at Lowest,
about 94% below the original-size equivalent; this excludes world/HUD/render
targets and is not a measurement of total process RAM or guaranteed FPS.
