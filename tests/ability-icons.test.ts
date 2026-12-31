import { describe, expect, it } from 'vitest';
import { HERO_IDS } from '../src/game/data/heroes';
import { CONSUMABLES } from '../src/game/data/consumables';
import { ARTS, nodesFor } from '../src/game/meta/skills';
import { SPELL_CATALOG } from '../src/game/meta/combat-loadout';
import { hordeGoods, campaignGoods } from '../src/game/meta/character-inventory';
import { artIcon, gearIcon, heroIcon, skillIcon, spellIcon, supplyIcon } from '../src/game/ui/ability-icons';

describe('illustrated ability, supply and shop catalog', () => {
  it('resolves every hero, spell, skill, Art and shop item to a painted cell', () => {
    const icons = [
      ...HERO_IDS.flatMap(hero => [heroIcon(hero,0), heroIcon(hero,1), heroIcon(hero,2), heroIcon(hero,3), heroIcon(hero,4),
        ...nodesFor(hero).map(skillIcon), ...hordeGoods(hero).map(gearIcon)]),
      ...SPELL_CATALOG.map(spellIcon), ...ARTS.map(art => artIcon(art.id)),
      ...Object.keys(CONSUMABLES).map(supplyIcon), ...[1,2,3].flatMap(m => campaignGoods(m).map(gearIcon)),
    ];
    for (const icon of icons) {
      expect(icon).toContain('horde-wall-buys.webp');
      expect(icon).toMatch(/background-position:[0-9.]+% [0-9.]+%/);
    }
    expect(new Set(HERO_IDS.map(id => heroIcon(id, 0))).size).toBe(HERO_IDS.length);
  });
});
