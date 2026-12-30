# Sprite restoration — v0.15.0

All 90 world identities now use explicit custom PNG sprite entries in Horde,
Campaign, the Archive, and the Storm visions. Missing identities or animation
assets produce a visible load error, never a procedural person or another NPC.
The complete previous 3D collection remains unchanged in source and Git history;
see [the model archive](3d-model-archive.md). Installers omit unused meshes but
retain existing portraits and their licenses.

## Artwork and animation

The earlier AI-painted eight-direction hero combat and nine enemy sheets remain
the default combat art. New ChatGPT Images sheets provide the remaining enemy
types, seven further Masked Eight identities, witch, thorn creature, hound,
Leviathan, sparrow, Lothen, and peaceful animation for the whole story cast.
Peaceful clips have breathing/weight shifts, walking, and conversation/work
gestures rather than sword-holding combat stances. Storm swimming and surfacing
have separate Christian and Natalie sheets.

New AI sheets have one authored three-quarter view, mirrored when facing the
opposite way; they are not represented as eight separately painted directions.
Six authored poses are typical; bodyless projectile-only cells are excluded.
Some sheets explicitly share a guard/special row. Work and dialogue cues can
share a noncombat hand-gesture clip. No synthetic in-between frames were added.
Legacy directional combat remains available independently for each co-op camera.

Alternate equipped weapons use aligned body/weapon PNG layers rasterized offline
from the preserved Blender meshes and skeletal actions. These are explicitly
model-derived sprites, not AI enemy artwork. Four sampled poses in eight views
use a shared grip animation (plus firing/reload poses), so the selected weapon
remains visible and aligned. Neither these bakes nor their authoring models
require runtime 3D character loading.

Animation phases follow simulation contact, pause and hitstop. Layer frames are
sampled together. Character skins, target highlights, concealment, shadows, hit
flash and short weapon trails remain supported.

### Signature-weapon regression coverage (v0.16.1)

Default signature weapons and equipped spoils have separate animation paths.
Christian and Wayward's legacy painted sheets have no separate `cast` or
`charge` clip. Their charge uses their own heavy windup, held before contact;
release still plays the normal, simulation-timed heavy attack. Casting and font
gestures can use that same character's authored ranged spell clip. Dedicated
charge sheets and aligned equipment clips keep their existing animation.

`tests/sprites.test.ts` checks the production motion selector against every
hero's default-weapon states. Clip assertions require a nonempty real result:
merely checking that a result is not `idle` previously let an empty string pass.
`scripts/sprite-smoke.mjs` tests an actual keyboard heavy hold/release, 210
signature action samples and the existing 3,080 equipped action samples, plus
the full Campaign/NPC/creature roster. Missing story/identity art still fails
visibly rather than falling back to a replacement person or idle pose.

## Reproducible sources

Original full-resolution AI outputs, generation prompts, selection receipts,
packing coordinates and hashes live in `art-source/sprite-refresh/`. The tool
did not expose a model version or seed; the records say so rather than inventing
them. Runtime packing only selects/crops/scales/aligns existing RGBA artwork.
Generated AI originals are retained; no whole 3D archive copies were created.

```powershell
powershell -NoProfile -ExecutionPolicy RemoteSigned -File scripts/pack-ai-sprites.ps1
node scripts/bake-equipment-sprites.mjs http://127.0.0.1:5175/
node scripts/apply-sprite-refresh.mjs
node scripts/catalogue-model-archive.mjs --check
node scripts/sprite-smoke.mjs http://127.0.0.1:5175/
```

## Connected Horde floors

The nine library storeys retain their purchases, room locks, caches and rewards.
Both connected floors are rendered throughout travel and arrival, with thin
decks and storey-bounded shelves so basement views remain open. Returning keeps
each floor's existing doors and loot state rather than rebuilding its contents.
Two physical flights and a turning landing connect adjacent storeys at 12-metre
intervals. Purchasing a gate does not move the player. Movement, turning back,
AI following and co-op arrival are continuous in world coordinates; cameras and
effects follow the actual elevation. Both human players must reach a landing.
The round countdown pauses while on the stairs and resumes its remaining time;
it never becomes a bell-activated or Campaign-objective round.

Each floor's supply room offers named gear, a disclosed attribute advantage and
weapon racks. Danger affects both outgoing and incoming damage with distance
from floor zero; the map and stair prompt show the multiplier before purchase.
