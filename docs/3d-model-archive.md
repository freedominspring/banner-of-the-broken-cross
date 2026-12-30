# Retained 3D model archive

World actors use sprites under the current user direction. The complete 3D cast
remains available at its existing paths for later editing, rendering or reuse.
The archive is a catalogue of those files, not another copy of them.

The historical 3D release is **v0.14.0**, Git revision
`d8452a96a154909cf931163e2ea879153922da49`. Its pipeline is documented in
[`3d-characters.md`](3d-characters.md); inspect that document at the pinned
revision when reproducing the historical renderer. The archive does not make
3D models a runtime requirement for sprite actors.

## Verify preservation

From the repository root, with Node and local Git available:

```powershell
node scripts/catalogue-model-archive.mjs --check
# The default command has exactly the same read-only behavior:
node scripts/catalogue-model-archive.mjs
```

Validation streams SHA-256 over the actual files, compares their sizes and
hashes with [`model-archive.json`](../art/characters/model-archive.json), and
checks the complete roster and its mesh/clip/rig relationships. It reads the
Blender file's data blocks without starting Blender or executing its scripts.
It also checks the pinned Git tag. Missing files, changed bytes, unlisted meshes,
changed identities, incompatible skeleton references, or missing editable
actions fail with a nonzero exit status. Validation never saves, rebuilds,
restores or rewrites an asset, catalogue, Git index or Git working tree.

The preservation record covers 211 files (1,247,621,827 bytes, including the updated desktop-runtime notices, shared license-tool voice credits and their generated additive voice-provenance notice; all original notice text and model/art bytes are unchanged):

| Retained resource | Count | Location |
| --- | ---: | --- |
| Character identities | 90 | `assets/models/*.b3d`, `manifest.json` → `characters` |
| Equipment attachments | 14 | `assets/models/weapon_*.b3d`, `manifest.json` → `attachments` |
| Shared animation libraries | 11 | `assets/models/clips-*.json` |
| Exported rig/action pairs | 522 | All actions in the 11 clip libraries |
| Editable source library | 1 | `art/characters/banner-character-library.blend` |
| Armatures in that library | 104 | One for each identity/attachment |
| Shared runtime material atlas | 1 | `assets/models/character-materials.png` (4096 × 4096) |
| Original generated material image | 1 | `art/characters/retro-material-atlas.png` |
| Anatomical/skin/hair authoring inputs | 31 | `art/characters/source/makehuman/` |
| Blender authoring/editor scripts | 8 | `scripts/blender/*.py` |
| Model-rendered portraits | 10 | `assets/models/portraits/*.png` |
| Release reference captures | 29 | `screenshots/v0.14.0/` |

The editable file actually contains **558 action data blocks**: the 522 named
exported actions plus 36 retained `hound-default / … .001` actions. Earlier
pipeline documentation's 522 refers to the exported action set. The catalogue
lists every editable action, marks the additional 36 separately, and verifies
that all 522 exported actions still exist in the source. No action was removed
or renamed to reconcile the counts.

## Find a model and its dependencies

`model-archive.json` is the searchable, machine-readable record. Its `models`
array lists every manifest ID, character/attachment kind, original manifest
metadata, `.b3d` path/size/hash, binary version/stride/vertex count/bounds,
bone names/parents, source art metadata, clip library ID/path/hash, shared
texture path, and editable collection/armature names.

For example, `christian` resolves to `assets/models/christian.b3d`,
`assets/models/clips-humanoid-sword.json`, the shared `character-materials.png`,
and `christian character` / `christian Skeleton.001` inside the source library.
`weapon_sword` is a separate attachment and uses the same compatible humanoid
clip library. Keep an identity's referenced clips and the shared material with
its mesh when reusing the runtime export.

The `clipLibraries` array records the actual skeleton bone order and every
action's duration, loop flag, 60 Hz frame count, sample count and matching
editable action name. The five rig families are humanoid, hound, bird,
instrument and serpent. Seven humanoid libraries plus hound and bird have
50 actions each; instrument and serpent have 36 each (9 × 50 + 2 × 36 = 522).

The `files` ledger records SHA-256, byte size, resource role and historical Git
blob ID for each retained file. `materials`, `editableLibrary`, `manifests` and
`provenance` provide direct entry points. The catalogue is excluded from its
own ledger, has no clock-dependent timestamp, and sorts its inventories for
deterministic output. It does not duplicate binary meshes, source materials,
animation samples or the Blender library.

Hashes describe actual working-tree bytes, including text line endings.
`baselineGitBlob` identifies the file stored in the historical commit; it is
not a claim that a later working copy has identical bytes to that Git blob.
Text checkout conversion can therefore cause an intentional hash difference.
Actively edited engine code, `docs/3d-characters.md`, and the historical combat
QA probe are recorded under `historicalDependencies` by their pinned Git blob,
so sprite implementation changes do not invalidate preservation of the art.

The preservation ledger deliberately excludes production gameplay QA scripts.
Their checks follow the current sprite renderer, so maintaining those checks
must not appear to change or lose archived 3D art. In particular,
`scripts/combat-feel-smoke.mjs` now tests sprites and is excluded from current
file hashes; its original v0.14.0 implementation is retained by Git revision
and blob ID under `historicalDependencies`. Dedicated archival inspectors
(`model-smoke.mjs` and `model-gallery.mjs`), Blender authoring scripts, licenses,
and every model, clip, texture and editable source remain in the hash ledger.
This selection change removes only the live combat probe's hash; it neither
accepts changed art hashes nor duplicates or restores the old script.

## Editable source, generators and references

Open the one `banner-character-library.blend` in Blender 4.5 LTS. Unhide the
desired character or attachment collection, select its armature, and choose
`rig-style / action` in the Action Editor. The meshes, weights, rigs, materials
and all retained actions remain editable; runtime `.b3d` is the game's compact
native GPU format rather than a general interchange format. Export other
formats from Blender when needed. The catalogue verifies source IDs and file
integrity; it does not substitute for a visual or animation review in Blender.

| Script or reference | Purpose |
| --- | --- |
| `scripts/blender/rebuild_retro.py` | Current geometry generator; `--only=christian,natalie` limits identities. Full generation can replace hand edits. |
| `scripts/blender/export_retro.py` | Exports existing edited meshes/actions; also saves the editable library. |
| `scripts/blender/build_characters.py` | Legacy geometry builder retained for animation authoring; `--animations-only` and `--clips=…` select action rebakes. |
| `scripts/blender/combat_poses.py` | Offline combat pose/foot/grip authoring helper. |
| `scripts/blender/update_anatomy.py`, `update_masks.py` | Selective fitting/editor passes. |
| `scripts/blender/render_characters.py`, `render_portraits.py` | Roster and portrait renders from the source library. |
| `scripts/model-smoke.mjs`, `model-gallery.mjs` | Retained archival 3D renderer inspection and captures; hashed in the ledger. |
| `scripts/combat-feel-smoke.mjs` | Current sprite combat QA; the historical 3D version is pinned in Git only. |
| `art/characters/roster-preview.png`, `screenshots/v0.14.0/` | Retained visual references, including roster/equipment and combat phases. |
| `art/characters/material-texture-prompt.md` | Original texture generation specification/provenance. |
| `art/characters/source/README.md` | Pinned MakeHuman source/pack provenance and transformations. |

The legacy builder reads look data from `src/engine/render/sprites.ts`.
For reproducible historical authoring, use the complete pinned revision in an
isolated worktree, including that file and the original runtime renderer.
The source scripts remain available, but authoring/export scripts write assets:
run them only for a deliberate edit, preferably in that isolated checkout
first. Archive validation itself requires no Blender installation, network,
build or release.

Retained licensing and attribution records are
`assets/models/CREDITS-MODELS.md`, `assets/models/MAKEHUMAN-CC0.md`,
`art/characters/source/makehuman/LICENSE.ASSETS.md`, `LICENSE-CONTENT`,
`LICENSE-MIT`, `LICENSE-APACHE`, `THIRD_PARTY_LICENSES.txt` and `TRADEMARKS.md`.
The local source README records MakeHuman revision
`a8bc2d54ff0ac92e78ff71431b1023eda42bf482` and pack SHA-256
`b542127a8e25547c7c29c19f2d1d2adb9a664c80396ecd694095dbc8028a0107`.
Original game content and third-party inputs retain their respective notices;
archiving does not change those licenses or grant new permissions.

## Inspect and recover incremental Git history

Git already retains incremental revisions of the one editable library and its
source/export files. Keep later art edits in that history rather than creating
redundant `.blend1`/`.blend2` copies. These inspection commands leave current
files and user changes intact:

```powershell
git status --short
git log --oneline -- art/characters assets/models scripts/blender
git show d8452a96a154909cf931163e2ea879153922da49:assets/models/manifest.json
git show d8452a96a154909cf931163e2ea879153922da49:docs/3d-characters.md
git show d8452a96a154909cf931163e2ea879153922da49:scripts/combat-feel-smoke.mjs
git diff d8452a96a154909cf931163e2ea879153922da49 -- assets/models art/characters scripts/blender
```

To inspect the old binary library or prepare a selective recovery, choose an
unused directory and materialize the revision separately:

```powershell
git worktree add --detach ..\barbelo-3d-v0.14.0-review d8452a96a154909cf931163e2ea879153922da49
```

That command creates an isolated checkout and leaves the active checkout and
index alone. Inspect/open files there; compare the selected historical file
with the current file before integrating a recovery. `git log -- <path>` can
identify another incremental revision to inspect the same way. Never restore
over an occupied path in the active checkout to inspect history. In particular,
avoid `git checkout <revision> -- <path>`, `git restore --source=… <path>`, or
PowerShell text redirection of `git show` for binary `.blend`/`.b3d` recovery.

A later recovery should preserve current user edits in Git or a separately
reviewed location, select only the intended files from the isolated checkout,
and review their dependencies and diff before integration. No recovery,
worktree creation, build, commit or release was performed to create this record.
The catalogue/checker was added after v0.14.0, so it is available in the current
checkout, not in the historical worktree.

## Update the record deliberately

After an intended archive edit, review the diff and provenance, then explicitly
regenerate the catalogue and validate it:

```powershell
node scripts/catalogue-model-archive.mjs --write
node scripts/catalogue-model-archive.mjs --check
node node_modules/vitest/vitest.mjs run tests/model-archive.test.ts
```

`--write` changes only `art/characters/model-archive.json`; `--json` prints the
same deterministic JSON without writing. Regeneration is never automatic on a
validation failure. The focused tests compare the complete record, require all
models/actions, enforce the production-QA/archive selection boundary, check
hash and roster drift reporting, and verify that the
default CLI leaves the catalogue and every archived file's size/mtime intact.
The binary source inspector deliberately targets the retained uncompressed,
64-bit little-endian Blender v405 file layout; a future differently saved
library requires an explicit inspector update before regeneration.
