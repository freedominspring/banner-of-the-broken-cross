import { weaponPurchaseIcon } from '../horde-wall-signs';
import type { Item as Gear, Slot } from '../meta/loot';
import { hordePurchaseArtCell } from '../render/horde-wall-signs';

const slotArt: Record<Slot, string> = {
  attunement: 'ring', head: 'hood', body: 'coat', hands: 'gloves', feet: 'boots', relic: 'name-stone',
};

// The inventory and the in-world signs share one painted atlas. Use specific
// silhouettes for recognizable named gear, then the standard art for its slot.
const namedArt: Partial<Record<Slot, readonly (readonly [RegExp, string])[]>> = {
  attunement: [
    [/\b(?:crystal|wrap|shard|grip|lothen)\b/i, 'crystal-wrap'],
    [/\b(?:sword|blade|edge)$/i, 'short-sword'],
    [/\b(?:dagger|knife)$/i, 'stone-dagger'],
    [/\blamp\b/i, 'lamp'],
    [/\b(?:manuscript|scroll)\b/i, 'copy-scroll'],
    [/\blens$/i, 'eye'],
  ],
  body: [[/\b(?:cloak|robe|wrap)\b/i, 'cloak']],
  relic: [
    [/\b(?:lamp|lantern)\b/i, 'lamp'],
    [/\b(?:lothen|blue light)\b/i, 'crystal-wrap'],
    [/\b(?:manuscript|scroll|strip of names)\b/i, 'copy-scroll'],
    [/\b(?:token|coin)\b/i, 'coin'],
    [/\b(?:seal|charm)\b/i, 'seal'],
    [/\b(?:clasp|ring|half-moon)\b/i, 'ring'],
  ],
};

export function itemVisual(_item: Gear): string {
  return 'url("./ui/horde-wall-buys.webp")';
}

/** Use on a square thumbnail with background-size: 400% 1200%. */
export function itemVisualPosition(item: Pick<Gear, 'name' | 'slot' | 'weapon'>): string {
  const weapon = item.weapon && weaponPurchaseIcon(item.weapon.id);
  const named = namedArt[item.slot]?.find(([name]) => name.test(item.name));
  const glyph = weapon?.glyph ?? named?.[1] ?? slotArt[item.slot];
  const cell = hordePurchaseArtCell(glyph) ?? hordePurchaseArtCell('name-stone')!;
  return `${cell.x / cell.size / 3 * 100}% ${cell.y / cell.size / 11 * 100}%`;
}
