# Blender character pipeline — v0.14.0

All world actors in Horde, Campaign, the Threshold Archive, and the two Storm visions use real rigged 3D meshes. No directional sprite sheets or procedural billboard people are used to render those actors. The old sprite files remain in source as archived art/reference and for legacy asset tests; new builds omit that retired 96 MB asset directory. They are not a fallback for a missing 3D character. HUD/selection portraits are rendered from the same Blender models.

## Art direction and coverage

Grounded retro console-action silhouettes, anatomical faces/hands, alpha-cut fitted hair, UV-textured layered armor, tailored travel clothing, creature-specific anatomy and weighted cloaks. The Two Towers screenshots guide detail/readability, not copied models, textures, characters or animations. This remains an original cast; artistic equivalence to a commercial production is a visual judgment, not established by triangle counts.

Version 0.14.0 rebuilds all 90 identities and 14 attachments. Human anatomy and four skin/hair authoring sets use explicitly CC0 MakeHuman core data, fitted and modified in Blender; costumes, armor, masks and nonhuman creatures are Banner designs. See `art/characters/source/README.md` and the shipped `assets/models/CREDITS-MODELS.md`. No MakeHuman application or GPL/AGPL code is included in the game. The built-in ChatGPT image tool supplied original material texture artwork, not character billboards.

- 90 identities: the existing 68 plus 22 Mission Two civilian/soldier/scout/mourner, crowned-child, Ash Witch, thorn-bound beast and avian sparrow identities. All have weighted meshes and real actions.
- Character consistency follows the existing story palette/bible. Natalie retains copper hair, green eyes, blue-gray clothing and orange scarf; Bard retains white hair/beard, violet clothing and lute; Christian retains laborer's clothing and cross; Wayward retains blue/red clothing and circlet. Campaign recolors remain locked to the story identity; earned Horde skins remain usable.
- Fourteen shared equipment attachments cover spoil blades, mauls, staffs, spears, bows, knives, oil vessels and firearm families. Equipped spoils/guns replace the signature weapon visually without changing inventory, damage, reach, ammunition or reload rules.
- Humanoid, hound, bird, instrument and serpent skeletons are separate. Eleven archetype action libraries share compatible skeletons instead of redundant per-person payloads.
- All libraries retain the original 36 actions (combat, locomotion, story and gun variants). Humanoid, hound and bird libraries also contain 14 story actions: pour, offer, knead, measure, ladle, write, injured, sit, mourn, direct, roll, cough, apple and gate_lift. Instrument/serpent remain at 36. Creatures retain nonhuman motion.

## Editable source and rebuild

Use `scripts/blender/rebuild_retro.py` for the current geometry. It retains the existing library's baked action data, fits source anatomy to the established skeleton, rebuilds every roster identity/equipment mesh, consolidates textures and exports provenance/budgets. `--review-only` renders a small cast and closeup without saving/exporting its meshes. The legacy builder remains available for animation authoring only; its primitive full rebuild and `--add-mission-two` geometry are not the current art pipeline. Add future identities to the look/roster data and deliberately extend the retro builder instead of reintroducing primitive placeholders. Do not overwrite later hand-sculpted revisions unintentionally.

`--only=christian,natalie` rebuilds selected identities while retaining the others. The generator's shared `polish_humanoid` pass fits sleeve roots beneath the shoulders, closes collar coverage and weights the speaking jaw. Fitting is marked per rig so repeating the pass cannot progressively distort the model.

Use `scripts/blender/export_retro.py` to export the existing library after hand-editing without regenerating its geometry or actions. Equipment visibility is determined by nonzero weapon weights, not merely an empty group in the armature's full group list; unarmed story faces/clothes remain visible and cloth retains its earned-skin tint channel.

`update_anatomy.py` selectively refits exposed face/neck/hand geometry, preserving costumes, rigs and baked actions; follow it with `export_retro.py`. Neck narrowing must be confined to the neck's height, never the hands. Part matching also checks short mesh-data names, avoiding Blender's 63-byte object-name truncation on long NPC identities. Asset tests require weighted, visible left/right hands on every humanoid.

`update_masks.py` applies the shared, revision-marked mask-depth fitting to the existing library and exports only the eleven affected actors. This keeps the carved shell in front of the anatomical face without moving the eyes, rig, costumes or baked actions. New builds apply the same fitting in `animal_mask`.

`art/characters/banner-character-library.blend` is the single editable Blender source library. Each identity has its own collection and named rig. Collections are initially hidden to keep authoring responsive: unhide the collection to edit it. Select its armature and choose the matching `rig-style / action` in Blender's Action Editor. Meshes include armature modifiers, joint weights, material definitions and named body/clothing/weapon pieces. The hound and sea serpent have their own actions and joint chains. Capes use two weighted secondary-motion bones.

Blender 4.5 LTS was used to generate and inspect the actual geometry/actions. These commands recreate the library, compact runtime meshes, portraits and review image from the checked-in generator. Replace the executable path as appropriate; no runtime Blender install is needed to play.

```powershell
& 'C:\path\to\blender.exe' --background --factory-startup --python-exit-code 1 --python scripts/blender/rebuild_retro.py -- --review-only
& 'C:\path\to\blender.exe' --background --factory-startup --python-exit-code 1 --python scripts/blender/rebuild_retro.py
# After hand-editing the library, export it rather than rebuilding it:
& 'C:\path\to\blender.exe' --background --factory-startup --python-exit-code 1 --python scripts/blender/export_retro.py
& 'C:\path\to\blender.exe' --background --factory-startup --python-exit-code 1 --python scripts/blender/render_portraits.py
& 'C:\path\to\blender.exe' --background --factory-startup --python-exit-code 1 --python scripts/blender/render_characters.py
npm run build
```

The generator is the reproducible starting point. When doing later hand-authored revisions, update the export/generator workflow deliberately before rebuilding: do not silently overwrite sculpted changes. Save one `.blend` library; Git records incremental source/art history, and Blender's redundant `.blend1/.blend2` autosave siblings are excluded. The existing content-addressed release backups remain in force.

For animation changes, preserve the existing meshes, materials, weights, identities and custom-named actions by opening that library and re-baking only the generated actions:

```powershell
& 'C:\path\to\blender.exe' --background --factory-startup --python-exit-code 1 --python scripts/blender/build_characters.py -- --animations-only
# Optional: re-bake a named subset without touching the other generated actions.
& 'C:\path\to\blender.exe' --background --factory-startup --python-exit-code 1 --python scripts/blender/build_characters.py -- --animations-only --clips=idle,ready,light1
```

The offline two-bone authoring helper in `scripts/blender/combat_poses.py` places grips and plants the feet before baking ordinary skeletal transforms; no runtime IK is required. Temporarily unhiding rig collections during export is essential for Blender's dependency graph to evaluate the pose correctly. Cached rigs retain their normal idle action when partially re-baked.

## Runtime format and animation

`assets/models/manifest.json` names character/equipment meshes, the shared 4096-square material/skin/hair atlas and action libraries. `.b3d` is the original native GPU format. Header: B3D1 magic, version, padded metadata length, triangle vertex count. Metadata includes bone names/parents, bind TRS, inverse binds, bounds, rig and vertex stride. Version 1's 48-byte position/normal/color/material/joints/weights/surface layout remains readable. Version 2 appends two UV floats for a 56-byte layout, with finite-coordinate/layout validation. Current exports all use version 2. Texture alpha cuts hair cards; inset UV islands and bounded mip levels limit atlas bleed. The renderer shares one mipmapped texture, applies subtle derivative-based relief, preserves cloth recoloring with the new stride, and frees the texture on teardown. Animation JSON/local TRS/60 Hz sampling and Blender Z-up to game Y-up conversion are unchanged.

WebGL2 performs four-weight skeletal deformation. Quaternion interpolation follows the shortest arc and poses cross-fade between actions. GPU geometry is shared by identity/earned skin; frames never allocate meshes. Assets load with four bounded fetch workers and validate hierarchy, indices, weights, sizes and skeleton compatibility. Missing/malformed assets produce a visible load error, not invisible actors or flat placeholder people. Small off-screen actors are culled independently for each view; giant serpents remain visible. Split-screen samples each actor once and renders the same pose from two genuinely different camera angles. Camera-compressed playable bodies fade per view instead of blocking the action. Existing lighting/fog, status tints, concealment, hit flashes, telegraphs, objective markers and ground shadows remain.

## Combat synchronization and preserved rules

The simulation remains authoritative. Attack animation phase maps anticipation to 0–38%, actual active damage to 38–48%, then recovery to 48–100%. Haste and equipped weapon speed therefore affect the visual strike and hit detection together. Buffered combo transitions and existing dodge/block cancels remain; trails follow the animated weapon through the strike, and whooshes begin at contact rather than on button press. Hit-stop and pause stop skeletal time; target-only hit-stop also stops that target's action. Death, knockdown and knockback use authored poses rather than idle fallbacks.

The v0.12.2 animation pass adds a quiet low sword guard, a separate combat-ready pose, neutral wrists, two-handed haft support, planted ankles, torso/hip weight transfer, distinct forehand/backhand/rising/thrust/heavy paths and cape follow-through. Equipped melee attachments select their compatible action library; guns keep their own carry variants. Melee cross-fades finish before the 38% contact phase even under haste. Hit and knockback poses begin visibly at impact rather than slowly winding into the reaction. Trails emphasize the active arc instead of drawing through most of recovery. Existing impact audio was verified using a real hit, decoded sound buffers and nonzero output; audio code and assets were deliberately left unchanged.

P2 melee now waits for its existing startup before applying damage. The hit checks position/range at contact and can be interrupted by stun, binding or dodge. AI attacks retain their established effective timing/balance and start their visible action at contact. No enemy health, player damage, reward, progression, campaign scripting or drop-rate changes are part of this release.

## Verification

- `npm test`: includes binary asset coverage/validation, rest-pose inverse-bind reconstruction, action availability/interpolation, quaternion normalization, distinct mask/creature rigs, timing/yaw and companion wind-up regressions, plus the existing gameplay/save/installer-policy suites.
- `node scripts/model-smoke.mjs http://127.0.0.1:5175/`: loads the actual roster/equipment, renders real meshes, checks WebGL errors, compares five strike skeleton poses, captures the in-game view and checks teardown.
- `node scripts/model-gallery.mjs http://127.0.0.1:5175/ screenshots/v0.14.0 --full-roster`: captures every identity and equipped attachment through the production renderer, plus wind-up/contact/follow-through and unarmed story poses. QA labels explicitly identify the inspection-only scaling of birds, instruments and the giant serpent.
- `node scripts/combat-feel-smoke.mjs http://127.0.0.1:5175/ screenshots/v0.14.0/combat`: captures guard/wind-up/contact/follow-through, causes a real melee hit, verifies successful impact playback and nonzero Web Audio output, and checks WebGL/teardown. Unit checks also measure sword clearance, hand/socket alignment, planted feet, gun poses and contact-time cross-fades.
- Existing menu/controller, complete campaign and repeated split-screen join/disconnect browser smoke scripts continue to apply, now checking models rather than sprite requests.
- Inspect `art/characters/roster-preview.png`, the ten model-rendered portraits and the actual-renderer roster/combat captures under `screenshots/v0.14.0/`. Blender renders alone do not establish gameplay correctness.

The v0.14.0 full suite passed 564 tests, with 13 skipped. Source inspection verified 104 identity/equipment rigs and all 522 retained editable actions. Real-browser checks passed impact audio, Horde automatic rounds/stairs/progression, repeated co-op joins/disconnects, Mission One's seven independent cells, and Mission Two's fourteen scenes, boss/antagonist sequence and completion. Browser checks use disposable profiles; they do not overwrite the installed player's saves. These checks establish functional coverage, not commercial art-quality parity or a hardware performance benchmark.

Browser and Windows desktop builds share these exact meshes, actions and renderer. Every release still generates the combined component-selecting installer, runs real NSIS upgrade-policy checks, compacts backups, and patches detected installed copies. Existing save keys, application identity and normal browser URL stay unchanged.
