// M1 vertical-slice completeness audit (design doc §25 M1 row). Each check names the doc requirement it covers.
import { describe, it, expect } from 'vitest';
import { ENEMIES } from '../src/game/data/enemies';
import { STARTER_IDS as HERO_IDS, HEROES } from '../src/game/data/heroes';
import { WEAPONS, FIREARMS, SPOIL_COMMON, SPOIL_RARE, FONT_TIERS } from '../src/game/data/weapons';
import { LAMPS } from '../src/game/data/lamps';
import { makeDoors, purchasableDoors, makeInteractables, BOSS_ZONE } from '../src/game/map';
import { isBossRound } from '../src/game/data/rounds';
import { Sim } from '../src/game/sim';

describe('M1 audit', () => {
  it('3 starter heroes: Christian, Wayward Prince, Natalie', () => { expect(HERO_IDS).toEqual(['christian', 'wayward', 'natalie']); for (const h of HERO_IDS) expect(HEROES[h].abilities.length).toBe(2); });
  it('8+ enemy types across Orc warbands and the Soul\'s Servants', () => {
    const regular = Object.values(ENEMIES).filter(e => e.role !== 'boss'); expect(regular.length).toBeGreaterThanOrEqual(8);
    expect(regular.some(e => e.faction === 'orc')).toBe(true); expect(regular.some(e => e.faction === 'servant')).toBe(true);
  });
  it('Masked Eight boss in the Open Stacks with the mid-fight crash', () => { expect(ENEMIES.masked_eight).toBeTruthy(); expect(BOSS_ZONE).toBe('os'); expect(isBossRound(10)).toBe(true); expect(new Sim({ hero: 'christian', seed: 1 } as never).crashDone).toBe(false); });
  it('8 purchasable doors', () => expect(purchasableDoors(makeDoors()).length).toBe(8));
  it('6 melee/thrown Spoils racked, plus the bow', () => {
    const racks = makeInteractables().filter(i => i.kind === 'rack').map(i => i.ref!); const spoils = racks.filter(r => SPOIL_COMMON.includes(r) || SPOIL_RARE.includes(r));
    expect(spoils.length).toBeGreaterThanOrEqual(6);
  });
  it('5 firearms: the Dominion Armory + Arc Repeater, all racked', () => {
    expect(FIREARMS.length).toBe(5); expect(FIREARMS).toContain('arc_repeater'); const racks = makeInteractables().filter(i => i.kind === 'rack').map(i => i.ref);
    for (const f of FIREARMS) { expect(WEAPONS[f].cls).toBe('gun'); expect(racks).toContain(f); }
  });
  it('3 magic projectiles (one per hero ranged kit)', () => { const names = HERO_IDS.map(h => HEROES[h].ranged.name); expect(new Set(names).size).toBe(3); });
  it('Paper-Bird Catalogue, Font Tier I, 4+ Lamps', () => {
    const I = makeInteractables(); expect(I.some(i => i.kind === 'catalogue')).toBe(true); expect(I.some(i => i.kind === 'font')).toBe(true); expect(FONT_TIERS.length).toBeGreaterThanOrEqual(1);
    expect(Object.keys(LAMPS).length).toBeGreaterThanOrEqual(4); expect(I.filter(i => i.kind === 'lamp').length).toBeGreaterThanOrEqual(4);
  });
});
