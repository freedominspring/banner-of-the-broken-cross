# Eight-direction painted actors and modular equipment

## Scoped heavy-animation repair and fitted clothing (v0.26.0)

Christian’s S heavy wind-up (combat row 0, column 3) is repaired with ChatGPT Images. The immutable edited PNG and exact prompt are under `art-source/book-cover-sprites/generated/repairs/`; `generated-files.json:selectedHeavyRepair` records the parent source, fixed canvas reduction, approval and selected atlas hash. `scripts/apply-christian-heavy-repair.mjs` packs only that pose against the fixed v0.25.0 baseline, updates its two overhead palms and garment mask, and leaves the other 95 combat cells and every other identity unchanged. The original AI artwork remains unchanged. Do not rerun the broad old body integration to repair this pose: it would replace the reviewed hand worksheet. Run `sprites:pack` and `sprites:check` after any source/manifest change, and inspect final native poses plus live equipment fit. The bounded `sprite-direction-smoke.mjs --christian-heavy-only --live-fit --require-eight-way --require-modular` gallery samples all three heavy frames in eight views with complete blade framing; it supplements, never replaces, the separate strict all-roster movement/co-op gate. MAIN’s independent semantic review is recorded in `generated/repairs/christian-heavy-review.json`.

Equipped body gear now selects four finite material variants of the actual animated garment through its pose-aware masks. Coats/robes/cloaks/leathers are no longer represented by a loose satchel, scarf or pauldron icon. This is material customization, not a full replacement silhouette; a cape is not newly animated and bare-headed actors do not acquire an unauthored hood. Unsupported head gear is no longer represented by a floating collar. Approved paired limb props and actual relic/attunement accessories retain their authored capabilities. Face/hair/skin and maskless special story actions remain unchanged. Campaign visuals use only the current story inventory; Horde and Archive retain their own items. Lazy texture generation respects the selected source resolution, and unused outfit textures are bounded and released.

The live game uses painted sprites, not the archived 3D character meshes.
All 90 actor identities have explicit equipment-capability metadata. The new
artwork covers 89 identities in 126 directional locomotion/combat atlases.
The user explicitly requested that the orc grunt retain its existing painted
sprites temporarily after two image-service rejections. Its existing cleaver
is part of that artwork; never draw an additional default cleaver over it.

## Identity and motion

`art-source/directional-sprites/generation-plan.json` records canonical designs
and the original prompt set. `generated-files.json` records each selected and
rejected candidate, workspace source, prompt, cleanup and repair provenance.
`visual-review.json` records main's human source review, independently of the
mechanical packing and runtime tests. The built-in ChatGPT Images tool was used;
the service did not expose a model version or seed.
Generated contact sheets and GPU diagnostics live in the ignored
`screenshots/directional-review/` and `screens/directional-review/` directories.
The source artwork, approval receipts, hashes and review generators are kept in
Git; these reproducible diagnostics do not need another stored image copy.

Rows are S, SW, W, NW, N, NE, E and SE: genuine painted viewpoints, not mirrored
or duplicated front views. Small genuine direction-repair strips replace the
incorrect source directions. Alpha cleanup, source rectangles and reviewed
lossless scale-1 regrids retain the actual painted anatomy. A whole source sheet
has one physical-size calibration; individual animation poses are never resized
to conceal a different body scale. Original pixels and hashes remain recorded.

Movement advances the gait by actual travelled world distance, including slopes
and stairs, rather than held movement buttons. Blocked movement stays planted.
Backward movement reverses the gait; pause/hitstop and discontinuous teleports
do not introduce catch-up footsteps. Direction hysteresis belongs to each
camera independently, so split-screen players can see different sides of the
same actor without resampling its animation twice. Starts/stops, skins and gear
changes preserve one actor's gait state. Existing attack contact and hitstop
timing, charged windups, controller behaviour, and mode boundaries remain intact.

## Layers, not alternative bodies

The equipment compositor draws independent eight-view weapons at per-pose
registered palms, with rotation and front/back occlusion. The weapon-only
library uses the retained, licensed equipment geometry, never a 3D body bake.
The original 211-file character-model archive remains unchanged. The independent
weapon meshes and their retained source paths are recorded in
`art-source/directional-sprites/modular-weapons/packing-report.json`.

Authored cyan palm dots and magenta axis batons are temporary registration marks,
which must be removed before visual release approval. Missing visible palms were registered through
human inspection in source coordinates. If the held palm is fully occluded by
a torso/cape, its anchor is explicitly null: do not attach the weapon to the
other, empty hand. An independent secondary palm is required for a second
weapon; never duplicate the primary anchor. A shield already painted into the
shieldbearer body does not receive a second default shield overlay.

### Clean painted hands (2026-10-09)

The initial strict-colour cleanup left shaded annotation contours, so those
intermediate combat bodies are not the selected release artwork. All 32 humanoid
combat sources received marker-free AI hand repairs. Main reviewed all 3,072
combat cells against their identities, directions, actual primary palms and
independent secondary palms. Equipment is registered against the new painted
hands, not obsolete coloured-dot coordinates. Newly occluded palms are explicitly
hidden; an empty visible hand is never substituted for the held palm.

`clean-hand-artwork.json` retains the prompts and immediate parent chain;
`hero-clean-body-integration.json` and `npc-clean-body-integration.json` retain
approved policy, source, geometry and output hashes. Christian's sole additional
cleanup removes a reviewed 23-pixel detached artifact by alpha only, with a
finite mask/receipt. RGB pixels and all other RGBA pixels remain unchanged.
Rejected hand-repair experiments and original generated PNGs stay immutable and
are not selected runtime assets. Do not run the obsolete marker cleaner on these
already repaired bodies. Final packing and live equipment-fit checks remain
independent gates, not consequences of source approval.

Six repaired sources have faint alpha envelopes crossing their old crop boxes.
`clean-body-layout-review.json` records lossless masked integer regrids: every
nonzero-alpha RGBA pixel is copied exactly once, with no redraw, scaling or
mirroring. Registered primary and independent secondary palms move by the same
per-cell translation, and their original hand-cell dimensions remain unchanged.
The Bull uses one reviewed standing-ground reference per direction across all
clips; this is not per-pose grounding. Shadow Binder has a separately reviewed
two-pixel transparent outer margin for a complete antialiased cape contour.
Never rerun the old source selector after these reviewed packing transforms;
it would replace final transformed registrations with intermediate inputs.

Idle/moving weapons use storage slots; peaceful story actions suppress held
weapons. Generic equipment changes do not load old equipment-specific body
artwork and do not change the character's face or costume. Unique retained story
animations keep their original frame size, root pivot and physical height.

Every actor has species-appropriate slots. Humanoids have torso, shoulder, neck,
waist and back accents. Creatures/instruments use core slots rather than
fake human hands/feet. Default costumes are not filled with arbitrary accessories.
Generic collars failed the species-fit review; creature neck sockets stay
unavailable until proper species-specific artwork and attachment tracks exist.
Existing inventory gear is projected live in Horde, Campaign, Archive and both
co-op views; P2 and their returning AI character use P2's own profile.

Clothing colours use conservative material masks. Faces, hair, exposed skin,
orc skin, original transparency and creature fur/scales are protected. A special
legacy clip without a reviewed mask stays its original colour instead of
recolouring the whole person. These masks and accessory accents are **not** an
infinite wardrobe or replacement silhouettes for arbitrary robes/armour.
Separate limb tracks are required before boots/bracers can appear as pairs;
unsupported limbs are deliberately not approximated by a single floating prop.
Their existing item statistics remain unchanged.

## Rebuild and release gates

Do not rerun preparation/staging over manual source choices. Registration and
layout proposals are reviewable pipeline steps; they do not themselves approve
AI artwork. Preserve the original input hashes and review any new candidate.

1. Review canonical identity, all eight views, gait/action poses and edges.
2. Review actual source-cell geometry, real repair strips and palm registrations.
3. Run `node scripts/preflight-direction-batch.mjs --selected --concurrency 4`.
4. Record the completed human review; pack with native Windows PowerShell 5.1.
5. Integrate final body atlases with `scripts/apply-directional-sprites.mjs`.
6. Build/review material masks, then dry-check the modular-equipment candidate.
7. Apply only after main approves the final packed images and layers.
8. Run strict directional/modular roster tests and the real GPU movement/co-op
   smoke. Inspect actual weapon/skin fit; pixel uniqueness alone cannot certify
   semantic facing or anatomical quality.
9. Follow `docs/versioning.md`: one version step, build/tests, commit/tag, both
   installers, 50 real isolated NSIS checks, actual Update-page inspection and
   in-place patching of detected installed components.

No save schema, economy, character stats, progression or campaign scripting is
changed by equipment presentation. Existing inventory UID ownership and unlock
rules remain authoritative.

## Matching painted rolls (v0.19.2)

The ten heroes and `masked_eight` / `masked_eight_hare` previously retained older
model-derived dodge bodies. Their canonical `dodge` now uses a dedicated painted
`directional/<identity>-dodge.png`: six real roll poses in eight authored views.
`dodge_unarmed` resolves to that same body for every weapon family and skin.
Historical `*/dodge.png`, equipment bakes and all archived 3D files remain intact.

`art-source/dodge-sprites/` records prompts, immutable original PNGs, reviewed
alpha-cleaned sources, two newly authored missing-direction strips, physical
calibration and individual source-to-frame transforms. `scripts/pack-dodge-sprites.ps1`
reuses the strict directional ink/gutter library without rerunning or changing
the historical directional-generation plan. Only whole sources are calibrated;
no pose or direction is individually resized. Upright recovery, not crouching
or inverted silhouette height, sets physical actor height.

Roll-specific costume/stow tracks follow the inverted body. Ground-supporting
palms are explicitly occluded; weapons use waist/back stow sockets. Garment tint
regions follow the pose and protect skin/hair instead of applying the standing
head cutoff to an upside-down face. Gameplay roll timing and simulation stay
unchanged. Run the full suite and
`node scripts/sprite-direction-smoke.mjs <production-url> --require-eight-way --require-modular --live-fit --dodge-cycle`
then inspect the actual WebGL idle-versus-roll galleries before release.

The frozen v0.17.0 runtime and final main-agent WebGL review are recorded in
`art-source/directional-sprites/release-verification-v0170.json`. This final
receipt links the immutable generation/integration receipts without changing
their historical flags. It records strict tests and the separately inspected
24 live-fit sheets, including intentionally unavailable unsafe equipment slots.

## Book-cover identities (v0.23.1)

Only Christian and Natalie receive new cover-faithful painted bodies. Their
eight current atlases contain 484 actual poses, including idle, locomotion,
dialogue, combat, roll and Storm vision actions. Independent SE repair strips
replace incorrect front-right source views; no mirroring or pose synthesis is
used. Their other historical sources/reports and all 88 other actor descriptors
remain immutable. The live default sword for Christian is an independent
eight-view golden-orange flaming blade, not a weapon baked into his body.

`art-source/book-cover-sprites/generated-files.json` records actual prompts,
original/selected hashes and the book reference. Its `packing-report.json`,
`equipment-registration.json`, `garment-mask-report.json` and review receipts
describe actual source transforms, new painted palms, separate secondary hands,
pose-aware stow tracks and safe clothing masks. Physical height uses a shared
identity calibration across all four atlases; action/gait/contact clocks remain
unchanged. Legacy inactive parry/cast descriptors bind the same new body as their
existing canonical aliases rather than retaining an obsolete costume.

Rebuild only this scoped addition with `scripts/book-cover-art.mjs prepare`,
`scripts/pack-book-cover-sprites.ps1`, and `scripts/apply-book-cover-sprites.mjs`.
These steps reset review gates; rerunning older all-roster ingestion would
incorrectly select historical Christian/Natalie art. Use
`scripts/review-book-sprites.mjs --registered` for native-coordinate overlays.
The explicit main approval command records an already completed human review;
it does not automatically certify anatomy or grant live GPU approval.

`art-source/book-cover-sprites/release-verification-v0231.json` binds the final
strict GPU run, affected/full regression suites and separately inspected live
Christian/Natalie combat and roll galleries to exact manifest/source hashes.
Painted HUD/selector portraits are cropped mechanically from the same new idle
bodies; original archived model portraits remain untouched. Their rebuild step
is `node scripts/pack-book-portraits.mjs`.

## Scene-scoped Archive loading (v0.23.2)

`SpriteLibrary.load` still validates and decodes the entire roster by default
for gameplay and strict release audits. The optional scene scope selects exact
actor identities and concrete alias targets before image decoding. It includes
all referenced default/aliased/loadout equipment recursively, plus explicitly
requested inventory accents; this never substitutes a body or edits artwork.
Declared alias/family policies remain validated even when combat clips are not
decoded by a peaceful scene.

The Archive requests all ten heroes and its four NPCs (Kayfa overlaps), and only
idle, run and talk actions and their unarmed aliases. Its 63 source images load
instead of the full 424-image roster. Every selectable hero remains ready for
an immediate switch, and skins and live inventory accessories remain available.
The loading status shows unique-image progress; cancelled loads cannot repopulate
disposed libraries or report missing people on a departed screen. Genuine errors
remain visible with a Return to title action.

`tests/sprite-loading.test.ts` covers scope, dependencies, masks, progress,
strict failures, disposal and the actual asset budget. Run
`node scripts/archive-loading-smoke.mjs <production-url>` and, after packaging,
`node scripts/archive-loading-smoke.mjs --native` against disposable profiles.
These verify repeated entry, real player/NPC drawing, walking, inventory and
leaving before decoding completes. No profile/save schema changes are involved.
