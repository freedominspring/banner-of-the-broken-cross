import { HERO_IDS, HEROES, type HeroId } from './heroes';
import { HERO_MAGIC_SCHOOLS, MAGIC_SCHOOLS } from './magic';
import { MASTERY_SPELLS } from './spell-variants';

export const SPELL_SLOTS = ['primary','alternate','ability1','ability2','ultimate'] as const;
export type SpellSlot = typeof SPELL_SLOTS[number];
export type SpellVisualId = `${HeroId}:${SpellSlot}`;
export interface SpellVisual { id: string; name: string; hero: HeroId; row: number; size: number; duration: number; mastery?: true; }
/** Authored six-frame rows, not a generic recolored particle cloud. */
export const SPELL_VISUALS = Object.fromEntries(HERO_IDS.flatMap(hero => {
  const h=HEROES[hero], school=MAGIC_SCHOOLS[HERO_MAGIC_SCHOOLS[hero]];
  const names=[...school.spells,...h.abilities.map(a=>a.name),h.ultimate.name];
  return SPELL_SLOTS.map((slot,row)=>[`${hero}:${slot}`,{id:`${hero}:${slot}`,name:names[row],hero,row,
    size:row===0?1.15:row===1?1.8:row===4?4.3:2.8,duration:row===4?1.15:row<2?.52:.8}]);
})) as Record<SpellVisualId,SpellVisual>;
const masteryVisuals = new Map(MASTERY_SPELLS.map(({ id, name, hero, size }, row) => [id, { id, name, hero, row, size, duration: .68, mastery: true } as const]));
export const HEALING_VISUAL_ID = 'innate:healing';
const healingVisual: SpellVisual = { id: HEALING_VISUAL_ID, name: 'Healing', hero: 'christian', row: MASTERY_SPELLS.length, size: .8, duration: .55, mastery: true };
export function spellVisual(id?: string): SpellVisual | undefined {
  return id === HEALING_VISUAL_ID ? healingVisual : id ? SPELL_VISUALS[id as SpellVisualId] ?? masteryVisuals.get(id) : undefined;
}
/** Separate casting, moving-core, impact and persistent-loop timings. */
export function spellFrame(age: number, duration: number, phase: 'cast'|'impact'|'loop'='cast') {
  const p=Math.max(0,Math.min(.999999,age/Math.max(.001,duration)));
  return phase==='loop'?1+Math.floor((Math.max(0,age)*12)%3):phase==='impact'?3+Math.floor(p*3):Math.floor(p*6);
}
export function spellUV(row: number, frame: number, rows = 5, tile = 128): readonly number[] {
  const inset=.5/tile;
  return [(frame+inset)/6,(row+inset)/rows,(frame+1-inset)/6,(row+1-inset)/rows];
}
