import type { HeroId } from '../data/heroes';
import type { SpellDef } from '../meta/combat-loadout';
import type { SkillNode } from '../meta/skills';
import { hordePurchaseArtCell } from '../render/horde-wall-signs';
import { itemVisualPosition } from './inventory-visual';

// Use the painted equipment atlas in both grids and scrolls. The adjacent
// label carries the full name and status even with images disabled.
const size = 'width:36px;height:36px;flex:0 0 36px;margin:4px 14px 4px 3px;';
function medallion(position: string) {
  return size + 'background-image:url("./ui/horde-wall-buys.webp");background-size:400% 1200%;background-position:' + position + ';';
}
export function gearIcon(item: Parameters<typeof itemVisualPosition>[0]) {
  return medallion(itemVisualPosition(item));
}
export function glyphIcon(glyph: string) {
  const cell = hordePurchaseArtCell(glyph) ?? hordePurchaseArtCell('lesson')!;
  return medallion(`${cell.x / cell.size / 3 * 100}% ${cell.y / cell.size / 11 * 100}%`);
}

const schools: Record<HeroId, [string, string, string, string, string]> = {
  christian: ['silver-blade','fire-word','anvil','closing-ranks','heart'],
  wayward: ['bell-lance','haste','veil','waking-song','ring'],
  natalie: ['crystal-wrap','lightning','eye','lamp','copy-scroll'],
  edmund: ['sledge','anvil','chains','spiked-maul','coat'],
  bard: ['short-sword','fire-word','waking-song','silver-blade','seal'],
  aseel: ['name-stone','falling-shelves','closing-ranks','gate','coat'],
  kayfa: ['arc-repeater','lightning','anvil','lamp','crystal-wrap'],
  stone: ['lamp','eye','paper-bird','waking-song','scouting'],
  amara: ['throwing-knives','veil','haste','stone-dagger','eye'],
  walter: ['stone-dagger','gate','chains','falling-shelves','veil'],
};
export const heroIcon = (hero: HeroId, skill: 0|1|2|3|4) => glyphIcon(schools[hero][skill]);
export function spellIcon(spell: SpellDef) {
  return spell.mastery ? glyphIcon(({ ward:'closing-ranks', fan:'fire-word', brand:'seal', needle:'bell-lance',
    wave:'falling-shelves', lattice:'chains', rivets:'anvil' })[spell.mastery.shape])
    : heroIcon(spell.hero, spell.nativeSlot === 'main' ? 1 : 2);
}
export function skillIcon(n: SkillNode) {
  if (n.tier === 5) return heroIcon(n.hero, 3);
  const mods = n.mods ?? {};
  const glyph = mods.hpMul || mods.finisherHeal ? 'heart' : mods.meleeDmg || mods.dmgMul ? 'silver-blade'
    : mods.magicDmg || mods.resGain ? 'crystal-wrap' : mods.staminaMul ? 'haste'
    : mods.parryMs ? 'closing-ranks' : mods.valorMul || mods.valorFinisher ? 'coin' : undefined;
  return glyph ? glyphIcon(glyph) : heroIcon(n.hero, n.branch === 0 ? 0 : n.branch === 1 ? 1 : 2);
}
export const artIcon = (id: string) => glyphIcon(id.startsWith('art_gun') ? 'pistol'
  : id.startsWith('art_parry') ? 'closing-ranks' : id === 'art_revive' ? 'waking-song'
  : id === 'art_finisher' ? 'heart' : id === 'art_lamp' ? 'lamp' : 'haste');
export const supplyIcon = (id: string) => glyphIcon(id === 'draught' ? 'heart' : id === 'salt' ? 'eye'
  : id === 'water' ? 'oil-flasks' : 'fire-word');
