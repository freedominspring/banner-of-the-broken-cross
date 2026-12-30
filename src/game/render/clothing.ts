// Fitted material variants of the actual animated costume, not floating icons
// or replacement bodies. The renderer's authored garment alpha masks protect
// faces, hair, hands, weapons and original transparency in every pose.
import type { HeroId } from '../data/heroes';
import type { Profile } from '../meta/save';
import type { Item } from '../meta/loot';
import type { SpritePoseOptions } from '../../engine/render/sprites';

export type ClothingMaterial = 'leather' | 'cloak' | 'patchwork' | 'robe';
const PALETTES: Record<ClothingMaterial, readonly number[]> = {
  leather: [128, 77, 43], cloak: [58, 94, 137],
  patchwork: [132, 77, 86], robe: [164, 170, 151],
};
export function clothingMaterial(item: Pick<Item, 'slot' | 'name'>): ClothingMaterial | undefined {
  if (item.slot !== 'body') return undefined;
  return /\b(leather|armor|armour|warden)\b/i.test(item.name) ? 'leather'
    : /\b(cloak|wrap|mantle|scarf)\b/i.test(item.name) ? 'cloak'
    : /\b(patched|three fabrics|coat)\b/i.test(item.name) ? 'patchwork' : 'robe';
}
export function recolorClothing(pixels: Uint8Array, material: ClothingMaterial) {
  const color = PALETTES[material];
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue;
    // Retain painted shading/seams rather than filling a flat silhouette.
    const light = .30 * pixels[i] + .59 * pixels[i + 1] + .11 * pixels[i + 2];
    const shade = Math.min(1.55, .32 + light / 155);
    for (let channel = 0; channel < 3; channel++) pixels[i + channel] = Math.min(255, Math.round(color[channel] * shade));
  }
}
type VisualProfile = Pick<Profile, 'stash' | 'equipped'>;
export function fittedClothingOptions(profile: VisualProfile | null | undefined, hero: HeroId,
  identity: string, options: SpritePoseOptions = {}): SpritePoseOptions {
  if (!profile || identity.split('@')[0] !== hero) return options;
  const uid = profile.equipped[hero]?.body;
  const item = uid && profile.stash.find(it => it.uid === uid && it.slot === 'body'
    && (!it.owner || it.owner === hero) && (!it.hero || it.hero === hero));
  const material = item && clothingMaterial(item);
  if (!material) return options;
  // Finite material key, not an item UID/level: no texture per random loot item.
  // Existing earned skin remains stored and returns immediately on unequip.
  return { ...options, skin: `${options.skin ?? 'default'}:outfit:${material}`,
    recolor: pixels => { options.recolor?.(pixels); recolorClothing(pixels, material); } };
}
