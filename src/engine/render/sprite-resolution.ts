/** Source-image detail is independent of the renderer's pixel/smooth/high filtering. */
export const SPRITE_RESOLUTIONS = ['lowest', 'low', 'original'] as const;
export type SpriteResolution = typeof SPRITE_RESOLUTIONS[number];
export const SPRITE_RESOLUTION_SCALE = { lowest: .25, low: .5, original: 1 } as const;
export type ReducedSpriteResolution = Exclude<SpriteResolution, 'original'>;

export interface SpriteResolutionVariant {
  /** Relative to the same sprites/ base as manifest.json, NOT resolution/index.json. */
  image: string; width: number; height: number; sha256: string;
  scale: number; scaleX: number; scaleY: number;
  /** Whole-atlas mipmaps can mix cells even when the base level has guards. */
  baseLevelOnly: true;
  /** Audit only: genuine alpha is never cleared to manufacture a gutter. */
  guard: { texels: 1; clearedPixels: 0; removedAlpha: 0; unsafePixels: number; unsafeAlpha: number; linearSafe: boolean };
}
export interface SpriteResolutionEntry {
  width: number; height: number; sha256: string; layoutSha256: string;
  variants: Record<ReducedSpriteResolution, SpriteResolutionVariant>;
}
export interface SpriteResolutionIndex {
  version?: 1;
  manifestSha256: string; generatorSha256: string; pngCodecSha256: string;
  /** SHA-256 of spriteResolutionIndexPayload(index), excluding this field. */
  indexSha256: string;
  images: Record<string, SpriteResolutionEntry>;
}
export interface SpriteResolutionAsset {
  image: string; resolution: SpriteResolution; width: number; height: number;
  sourceWidth: number; sourceHeight: number; sourceSha256: string; sha256: string;
  scale: number; scaleX: number; scaleY: number; baseLevelOnly: boolean; cellClampRequired: boolean;
}

export function normalizeSpriteResolution(value: unknown): SpriteResolution {
  return SPRITE_RESOLUTIONS.includes(value as SpriteResolution) ? value as SpriteResolution : 'lowest';
}
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function sourcePath(image: unknown): asserts image is string {
  if (typeof image !== 'string' || !/^[a-zA-Z0-9_./-]+\.png$/.test(image)
    || image.split('/').some(part => !part || part === '.' || part === '..')
    || image.startsWith('resolution/')) throw new Error('Invalid original sprite path: ' + String(image));
}
function validHash(value: unknown) { return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value); }
function dimension(value: unknown): value is number { return Number.isInteger(value) && (value as number) > 0 && (value as number) <= 16384; }
export function spriteVariantPath(image: string, resolution: SpriteResolution): string {
  sourcePath(image);
  if (!SPRITE_RESOLUTIONS.includes(resolution)) throw new Error('Invalid sprite resolution: ' + resolution);
  return resolution === 'original' ? image : `resolution/${resolution}/${image}`;
}
function validateEntry(image: string, value: unknown): asserts value is SpriteResolutionEntry {
  sourcePath(image);
  if (!record(value) || !dimension(value.width) || !dimension(value.height)
    || !validHash(value.sha256) || !validHash(value.layoutSha256) || !record(value.variants))
    throw new Error(image + ': invalid sprite resolution source metadata');
  for (const level of ['lowest', 'low'] as const) {
    const v = value.variants[level], scale = SPRITE_RESOLUTION_SCALE[level];
    if (!record(v) || typeof v.image !== 'string' || !v.image.startsWith(`resolution/${level}/`))
      throw new Error(image + ': missing/invalid ' + level + ' sprite variant');
    // Variants may share a deterministic, deduplicated output file within a level.
    sourcePath(v.image.slice(`resolution/${level}/`.length));
    if (!dimension(v.width) || !dimension(v.height) || !validHash(v.sha256)
      || v.width !== Math.max(1, Math.round(value.width * scale))
      || v.height !== Math.max(1, Math.round(value.height * scale))
      || v.scale !== scale || v.scaleX !== v.width / value.width || v.scaleY !== v.height / value.height
      || v.baseLevelOnly !== true || !record(v.guard) || v.guard.texels !== 1
      || v.guard.clearedPixels !== 0 || v.guard.removedAlpha !== 0
      || !Number.isInteger(v.guard.unsafePixels) || (v.guard.unsafePixels as number) < 0
      || (v.guard.unsafePixels as number) > v.width * v.height
      || !Number.isInteger(v.guard.unsafeAlpha) || (v.guard.unsafeAlpha as number) < 0
      || (v.guard.unsafeAlpha as number) > (v.guard.unsafePixels as number) * 255
      || v.guard.linearSafe !== (v.guard.unsafePixels === 0))
      throw new Error(image + ': invalid ' + level + ' sprite variant metadata');
  }
}
function validateHeader(value: unknown): asserts value is SpriteResolutionIndex {
  if (!record(value) || value.version !== undefined && value.version !== 1 || !record(value.images)
    || !['manifestSha256', 'generatorSha256', 'pngCodecSha256', 'indexSha256'].every(key => validHash(value[key])))
    throw new Error('Invalid sprite resolution index/provenance');
}
/** Validate once after fetching the sidecar. Optional expected hash detects stale manifests. */
export function validateSpriteResolutionIndex(value: unknown, expectedManifestSha256?: string, expectedIndexSha256?: string): SpriteResolutionIndex {
  validateHeader(value);
  if (expectedManifestSha256 !== undefined && value.manifestSha256 !== expectedManifestSha256)
    throw new Error('Stale sprite resolution index: manifest hash differs');
  if (expectedIndexSha256 !== undefined && value.indexSha256 !== expectedIndexSha256)
    throw new Error('Sprite resolution index payload hash differs');
  if (!Object.keys(value.images).length) throw new Error('Empty sprite resolution index');
  for (const [image, entry] of Object.entries(value.images)) validateEntry(image, entry);
  return value;
}
/** No silent fallback: missing/corrupt variants must be surfaced to the loader. */
export function resolveSpriteResolution(index: SpriteResolutionIndex, image: string, resolution: SpriteResolution): SpriteResolutionAsset {
  validateHeader(index); sourcePath(image);
  if (!SPRITE_RESOLUTIONS.includes(resolution)) throw new Error('Invalid sprite resolution: ' + resolution);
  const entry = Object.prototype.hasOwnProperty.call(index.images, image) ? index.images[image] : undefined;
  if (!entry) throw new Error('Missing sprite resolution entry: ' + image);
  validateEntry(image, entry);
  const original = resolution === 'original';
  const variant = original ? undefined : entry.variants[resolution];
  return { image: variant?.image ?? image, resolution, width: variant?.width ?? entry.width, height: variant?.height ?? entry.height,
    sourceWidth: entry.width, sourceHeight: entry.height, sourceSha256: entry.sha256, sha256: variant?.sha256 ?? entry.sha256,
    scale: variant?.scale ?? 1, scaleX: variant?.scaleX ?? 1, scaleY: variant?.scaleY ?? 1,
    baseLevelOnly: !original, cellClampRequired: !!variant && !variant.guard.linearSafe };
}
/** Use naturalWidth/naturalHeight, not CSS/virtual image dimensions. */
export function validateSpriteResolutionImage(asset: SpriteResolutionAsset, width: number, height: number): void {
  if (width !== asset.width || height !== asset.height)
    throw new Error(`${asset.image}: expected ${asset.width}x${asset.height} image, got ${width}x${height}`);
}
/** Call validateSheet with asset.sourceWidth/sourceHeight FIRST. Keep its source
 * geometry (including fractional rectangles, anchors, grips and directionOrder)
 * unchanged. Pass that plain layout here, before adding lazy texture getters. */
export function scaledSheetLayout<T extends object>(layout: T, asset: SpriteResolutionAsset, imageWidth: number, imageHeight: number) {
  validateSpriteResolutionImage(asset, imageWidth, imageHeight);
  return { ...layout, w: asset.sourceWidth, h: asset.sourceHeight,
    textureWidth: asset.width, textureHeight: asset.height, scaleX: asset.scaleX, scaleY: asset.scaleY };
}
/** Optional per-frame shader sampling clamp, NOT replacement geometry/UVs.
 * For tight fractional cells, clamp the interpolated source UV in the fragment
 * shader to texel centers whose box footprints lie wholly inside this cell.
 * Keep the existing vertex UVs, normalized anchors and quad dimensions intact.
 * Texture-level CLAMP_TO_EDGE alone only protects the outer atlas boundary. */
export function spriteResolutionSampleBounds(rect: readonly number[], asset: SpriteResolutionAsset): [number, number, number, number] {
  if (rect.length !== 4 || !rect.every(Number.isFinite) || rect[0] < 0 || rect[1] < 0 || rect[2] <= 0 || rect[3] <= 0
    || rect[0] + rect[2] > asset.sourceWidth || rect[1] + rect[3] > asset.sourceHeight)
    throw new Error('Invalid source cell rectangle');
  const [x, y, w, h] = rect;
  const x0 = Math.ceil(x * asset.scaleX - 1e-9), x1 = Math.floor((x + w) * asset.scaleX + 1e-9) - 1;
  const y0 = Math.ceil(y * asset.scaleY - 1e-9), y1 = Math.floor((y + h) * asset.scaleY + 1e-9) - 1;
  if (x0 > x1 || y0 > y1) throw new Error('Sprite cell has no complete reduced texel: ' + asset.image);
  return [(x0 + .5) / asset.width, (y0 + .5) / asset.height, (x1 + .5) / asset.width, (y1 + .5) / asset.height];
}
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (record(value)) return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}
/** Pure payload helper; hash with browser crypto.subtle or Node crypto at the boundary. */
export function spriteResolutionIndexPayload(index: SpriteResolutionIndex): string {
  const { indexSha256: _, ...payload } = index;
  return JSON.stringify(canonical(payload));
}
