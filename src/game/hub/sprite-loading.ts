import { HEROES, type HeroId } from '../data/heroes';

// Preserve every selectable hero, but decode only peaceful Archive actions.
// Both concrete and unarmed names retain real alias targets without replacement art.
export const ARCHIVE_SPRITE_ACTIONS = ['idle', 'idle_unarmed', 'run', 'run_unarmed', 'talk', 'talk_unarmed'] as const;
export function archiveSpriteIds(hero: HeroId, npcs: readonly string[]): string[] {
  return [...new Set([hero, ...npcs, ...Object.keys(HEROES)])];
}
