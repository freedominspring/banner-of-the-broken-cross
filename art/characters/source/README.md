# Anatomical authoring inputs

These are data assets, not a dependency on the MakeHuman application or its
GPL/AGPL code. The final meshes are fitted, clothed, rigged and exported in
Blender for Banner of the Broken Cross. No Lord of the Rings assets are used.

## License and provenance

MakeHuman core graphical assets are CC0 1.0. The complete license is retained in
`makehuman/LICENSE.ASSETS.md`, with a copy shipped beside the exported models.
The original copyright/license headers are retained in all OBJ, target and
material/fitting files. A generated `assets/models/art-manifest.json` records
the SHA-256 of each retained authoring input.

- Repository: https://github.com/makehumancommunity/makehuman
- Pinned revision: `a8bc2d54ff0ac92e78ff71431b1023eda42bf482`
- Base: `makehuman/data/3dobjs/base.obj` (hm08).
- Morphs: `makehuman/data/targets/macrodetails/caucasian-{male,female}-{young,old}.target`
  plus `caucasian-male-child.target`; local filenames omit the ethnicity prefix.
- Core system asset pack listing and per-asset CC0 declarations:
  https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html
- Pack downloaded 2026-10-08:
  https://files2.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip
- Pack SHA-256: `b542127a8e25547c7c29c19f2d1d2adb9a664c80396ecd694095dbc8028a0107`
- Only four skin sets (young/old Caucasian male/female) and four hair sets
  (`short01`, `short02`, `long01`, `ponytail01`) are retained. Unused clothing,
  normal maps, thumbnails, applications and the complete pack are not shipped.

The core pack's retained MHCLO and MHMAT files explicitly state the September
2020 CC0 release by Data Collection AB, Joel Palmius and Jonas Hauquier.
The pack listing also independently labels each selected core asset CC0.

## Transformation

Only exposed face/neck/hand anatomy is exported. Costumes cover all actors.
The base's non-rendered landmark groups fit its anatomy to the existing Banner
rest skeleton. Hair fitting maps are evaluated against each morphed head.
Hair/skin textures are consolidated, color-neutralized and tinted by the
established character palette. Armor, costumes, weapons, animal masks,
nonhuman creatures, story identities and combat actions are Banner designs.

The game has no runtime dependency on MakeHuman, Blender, an online service,
an API key or a paid asset subscription.
