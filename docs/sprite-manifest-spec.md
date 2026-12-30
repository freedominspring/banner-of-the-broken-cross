# Sprite Manifest Spec (v1) — Barbelo Horde / Lothen Engine

Owner: engine/gameplay lead. Audience: the sprite/art worker. **The engine loads exactly this format.**
Anything missing falls back to a colored placeholder billboard, so ship partial sets any time.

## Location
- Manifest: `assets/sprites/manifest.json`
- Images: PNG (RGBA, straight/non-premultiplied alpha, transparent background) under `assets/sprites/`.
  Paths in the manifest are relative to `assets/sprites/`.

## Sheet layout (one PNG per character per animation)
- **Rows = 8 directions**, **columns = frames** (left → right in playback order).
- Every cell is exactly `frameWidth × frameHeight` px, no padding, no trimming (keep the pivot stable).
- Row order is fixed (unless overridden with `directionOrder`):
  `0:S  1:SW  2:W  3:NW  4:N  5:NE  6:E  7:SE`
- Direction meaning = **which way the character faces as seen by the viewer/camera**:
  - `S` = facing the camera (front view), `N` = back to the camera,
  - `E` = facing screen-right (right profile), `W` = facing screen-left,
  - `SE` = front three-quarter turned toward screen-right, etc.
- Render with an orthographic camera at ~25–30° elevation looking down slightly (matches the chase cam),
  the character centered horizontally with **feet on the pivot point** in every frame.
- Max image size 4096×4096 (so ≤16 frames at 256 px). Larger clips: split into two animations.
- Optional `mirror: true` on a character means only rows S, SW, W, NW, N are meaningful and the engine
  mirrors W-side rows for the E side (NE←NW, E←W, SE←SW). Asymmetric heroes should use all 8 rows.

## manifest.json
```json
{
  "version": 1,
  "characters": {
    "christian": {
      "frameWidth": 256,
      "frameHeight": 256,
      "pivot": [0.5, 0.92],
      "worldHeight": 2.2,
      "mirror": false,
      "license": "own",
      "aiGenerated": true, "model": "<model>", "modelVersion": "<hash>", "modelLicense": "<license>", "seed": 1234,
      "prompt": "<prompt>", "humanEdits": [{ "who": "art-worker", "when": "2026-10-03", "what": "pivot alignment" }],
      "animations": {
        "idle":   { "image": "christian/idle.png",   "frames": 8,  "fps": 8,  "loop": true },
        "run":    { "image": "christian/run.png",    "frames": 10, "fps": 14, "loop": true },
        "light1": { "image": "christian/light1.png", "frames": 6,  "fps": 18, "loop": false, "hitFrame": 3 },
        "heavy":  { "image": "christian/heavy.png",  "frames": 10, "fps": 14, "loop": false, "hitFrame": 6 }
      }
    }
  }
}
```

Field reference:
| Field | Required | Meaning |
|---|---|---|
| `version` | yes | Always `1` for this spec |
| `characters.<id>` | yes | Character id (see list below) |
| `frameWidth`, `frameHeight` | yes | Cell size in px |
| `pivot` | no (default `[0.5, 0.92]`) | Normalized point inside the cell that sits on the ground (x from left, y from top) |
| `worldHeight` | no (default per id) | World height in meters that the **full cell height** maps to |
| `mirror` | no (default false) | See above |
| `directionOrder` | no | Override row order, e.g. `["S","SE","E","NE","N","NW","W","SW"]` |
| `license` | yes | `own`, `CC0`, or `CC-BY-4.0` (with `attribution`) |
| `aiGenerated` | yes | `true` if any part of the sheet came from an image model |
| `model` | if aiGenerated | Model name (e.g. `stable-diffusion-xl-base`) |
| `modelVersion` | if aiGenerated | Exact version / checkpoint hash |
| `modelLicense` | if aiGenerated | License of the model weights (e.g. `CreativeML-OpenRAIL++-M`) |
| `loraHash` | no | Hash of any LoRA/adapter used (plus training-image source refs in `docs/`) |
| `seed` | if aiGenerated | Seed(s) used (number or array) |
| `prompt` | if aiGenerated | Prompt text (policy: no living artists, no third-party characters/brands, no real likenesses) |
| `humanEdits` | yes | Array of `{who, when, what}` describing manual paintover/cleanup (empty array if none) |
| `animations.<name>.image` | yes | PNG path relative to `assets/sprites/` |
| `animations.<name>.frames` | yes | Number of columns used |
| `animations.<name>.fps` | no (default 12) | Playback rate (engine also time-scales attacks to gameplay timing) |
| `animations.<name>.loop` | no (default true for idle/run/block, false otherwise) | |
| `animations.<name>.hitFrame` | no | Frame index where the strike lands (informational; gameplay timing is authoritative) |
| `animations.<name>.directions` | no (default 8) | `1` = a single row used for all facings (e.g. death smoke, pickups) |

## Character ids the engine requests
Heroes: `christian`, `wayward`, `natalie`
Enemies: `orc_grunt`, `orc_spearman`, `orc_shieldbearer`, `orc_archer`, `cultist_invoker`, `masked_servant`, `gray_hound`, `borrowed_courier`, `masked_eight` (boss assassin; optional per-mask variants `masked_eight_hare`, `masked_eight_bull`, …)

## Animation names the engine requests (use any subset; missing → fallback chain)
`idle`, `run`, `light1`…`light5`, `heavy`, `block`, `parry`, `dodge`, `hit`, `ability1`, `ability2`,
`ultimate`, `finisher`, `ranged`, `aim`, `downed`, `death`, `attack` (enemy generic), `cast` (casters).
Fallback chain: `lightN → light1 → attack → idle`, `heavy → attack → idle`, `ranged/cast/aim → attack → idle`,
`dodge/parry/block/hit → idle`, `death → hit → idle`, `run → idle`. A character with only `idle` is valid.

## Default world heights (meters, full cell height) if `worldHeight` omitted
Heroes 2.2, orcs 2.3, hound 1.4, masked servants 2.3, Masked Eight 2.5.

## Checklist for the art worker
1. Feet on the pivot in every frame, same scale across all animations of a character.
2. Transparent background, no baked shadow (the engine draws a blob shadow).
3. Faction color keys (§19.1): Orcs olive/rust, servants black/bronze, cultists red, Magisterium red-gray.
4. Update `manifest.json` atomically (write to a temp file then rename) so the game never reads half a file.
