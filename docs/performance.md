# Low-end rendering audit — v0.23.4

This release changes presentation and scheduling, not simulation rules, actor
artwork, character progression or save schemas. The same frontend ships in both
installed components. Historical full-detail assets and the 3D archive remain
intact.

## Fresh/reset defaults

Lowest selects a 960×540 resolution budget at 50% scale: 480×270 at 16:9, with
aspect-preserving dimensions on other screens, including high-DPI/4K displays.
Menus and the HUD remain sharp at the viewport resolution. It uses crisp sprite
filtering, low scenery detail, four dynamic lights, zero decorative particle
density and a 30 FPS cap. The higher presets remain selectable in Settings.
Saved graphics/accessibility/controls/audio options are preserved; Reset graphics
explicitly applies the new default. Existing saves never require migration.

Fresh desktop startup uses borderless fullscreen without changing the monitor
mode. Confirmed display choices are retained in `barbelo.display.v1`; Windowed
remains available, exclusive mode retains driver verification and the 15-second
preview rollback. Browser fullscreen cannot be requested without user input:
the first Start key or click attempts it once, with a safe tab fallback if denied.

Recording-software guidance is removed from the actual game menus. The native
Direct3D surface and window/fullscreen functionality remain supported; removing
UI wording does not remove the renderer or its original licenses.

## Bottlenecks and changes

- Native-resolution, 16-light defaults made screen size/DPI an unbounded cost.
  Lowest now has a fixed pixel budget; low materials retain shelves, grout,
  water, fog and important emissive surfaces without fine procedural noise.
- WebGL requested both multisampling and preserved drawing buffers. Every view
  already clears before rendering; disable these extra copies/bandwidth costs.
  Readback diagnostics render and read in the same JavaScript call.
- Pixel-quality textures still generated unused mipmap chains, adding roughly
  one third of the base texture size to GPU storage and delaying first draws.
  Defer mipmaps until smooth/high filtering is actually selected; generate once
  without replacing textures. Keep already generated chains for later switches.
- The native compositor targeted 120 FPS regardless of the gameplay cap.
  Propagate the selected 30/60/120 cap (uncapped remains 120), including restore
  after minimization. Start title rendering at 30; retain the five-FPS minimized
  path. During a slow GPU fence, yield after a short fast path without releasing
  a shared texture before consumption finishes.
- Offscreen body/equipment quads still triggered lazy texture uploads, instance
  uploads and GPU submissions. Test the actual rotated, off-centre billboard
  against each camera's six planes before requesting its texture. Keep intersecting
  oversized weapons, all eight views, palm registration, per-camera hysteresis,
  shared gait/action sampling and strict missing-art failures unchanged.
- The entire sprawling arena's lights were sorted every frame with repeated
  scoring. Stable bounded top-k selection scores each light once and produces
  exactly the same lamp order, including ties and the campaign objective light.
- Particle count could bypass the effects slider through tracers and shafts.
  Bound optional particle allocations by density; zero truly suppresses those
  effects and Archive dust. Primary animated spells, dangerous hazard decals,
  objective indicators, hitstop/audio and silver reward visuals remain separate.
- Title/results ember canvases resized on every refresh, clearing their state
  and reallocating backing stores. Resize only when dimensions change, render
  at 30 FPS, and skip painting hidden documents.

## Verification and limits

Use `npm test` with strict directional/modular environment flags; run the real
`scripts/graphics-smoke.mjs` for both modes, including same-frame pixel-identical
world and rotated-sprite culling across camera angles. Run the complete roster's
`scripts/sprite-direction-smoke.mjs --require-eight-way --require-modular` to
check GPU movement, blocked gait, split-screen cameras and pause/hitstop.
Package and run `scripts/native-desktop-smoke.mjs` and both browser/native Archive
loading checks with isolated profiles; inspect native presentation as well as
the web renderer. Preserve the 50 real installer upgrade fixtures and patch
detected installed copies after building the release.

`node scripts/graphics-benchmark.mjs <production-url>` compares warmed Lowest
scenes; `--legacy-settings` explicitly selects the old 640×360 diagnostic scene,
16 lights/full detail and all decorative effects. Software-GPU timings are
comparative diagnostics, not guaranteed FPS or minimum PC requirements. Measure
one GPU workload at a time. All 90 identities and their gameplay actions still
decode at run startup; the existing Archive-only scope remains separate. This
pass does not claim to eliminate that full-roster CPU image-memory cost.

### Recorded comparative diagnostics

Warmed stationary scenes, Edge/SwiftShader, seed 7, 1280×720 viewport, 45 samples
after 20 warm-up frames; no simultaneous GPU workload. These are milliseconds
between submitted frames, not supported-hardware FPS guarantees. The legacy
diagnostic uses a 640×360 buffer, full detail/16 lights and decorative effects;
Lowest uses 480×270, low detail/four lights and zero decorative particles.

| Scene | v0.23.3 legacy | v0.23.4 same legacy settings | v0.23.4 Lowest |
| --- | ---: | ---: | ---: |
| Horde | 972.87 ms | 933.11 ms | 308.22 ms |
| Campaign opening | 266.40 ms | 97.02 ms | 49.19 ms |

Lowest Campaign submitted six draws and 752 instance-upload bytes versus twelve
draws and ~2,927 bytes in the old run. Lowest Horde instance uploads averaged
3,152 bytes versus ~38,414 previously, mostly from suppressing decorative FX.
Every sampled run reported zero WebGL and frontend errors. The engine's existing
ECS query cache and fixed-step gameplay remain in place; no AI/physics reductions
or smaller enemy waves are used to manufacture these improvements.
