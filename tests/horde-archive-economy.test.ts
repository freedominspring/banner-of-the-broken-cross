import { describe, expect, it } from 'vitest';
import { Rng } from '../src/engine/math';
import { WEAPONS } from '../src/game/data/weapons';
import { createWeaponItem, restoreWeaponItem } from '../src/game/meta/carried-weapons';
import { archiveWeaponServices, buyHordeItem, exchangeSilver, HORDE_SILVER_RESERVE, hordeGoods, serviceArchiveWeapon, surplusHordeSilver } from '../src/game/meta/character-inventory';
import { grantExtractionCommission, orderCommission, tickCommissions } from '../src/game/meta/commissions';
import { nextGearUpgrade, upgradeMul, type Item } from '../src/game/meta/loot';
import { newProfile } from '../src/game/meta/save';
import { archiveWeaponTemperPreview } from '../src/game/shop-previews';

const boots: Item = { uid: 'kept-boots', name: 'Kept boots', slot: 'feet', rarity: 'common', ilvl: 5, level: 1, rerolls: 0, affixes: [{ id: 'hpMul', v: .04 }] };

describe('Horde Archive economy', () => {
  it('offers a real breakpoint for affix gear and excludes physical weapons and empty gear', () => {
    const gun = createWeaponItem('service_pistol', 'christian')!;
    expect(nextGearUpgrade(gun, 10)).toBeUndefined();
    expect(nextGearUpgrade({ ...boots, affixes: [] }, 10)).toBeUndefined();
    expect(nextGearUpgrade(boots, 0)).toBeUndefined();
    expect(nextGearUpgrade(boots, 3)).toBe(3);
    expect(nextGearUpgrade({ ...boots, level: 5 }, 6)).toBe(6);
    expect(nextGearUpgrade({ ...boots, level: 6 }, 10)).toBe(10);
    expect([3, 6, 10].map(upgradeMul)).toEqual([1.25, 1.5, 1.8]);
    for (let level = 0; level <= 10; level++) expect(upgradeMul(level)).toBeGreaterThanOrEqual(1 + .04 * level);
  });

  it('tempers a banked weapon without minting ammo and charges upkeep to its owner', () => {
    const p = newProfile(1);
    p.rank = 7; p.silver = 1600; p.dust = 30; p.heroes.wayward.silver = 150;
    const gun = createWeaponItem('service_pistol', 'wayward', { durability: 50 })!;
    gun.weapon!.gun!.mag = 1; gun.weapon!.gun!.reserve = 3;
    p.stash.push(gun);
    const price = archiveWeaponServices(p, 'wayward', gun.uid)!;
    expect(archiveWeaponTemperPreview(p, 'wayward', gun)).toContain('Weapon damage ×1 → ×2');
    expect(serviceArchiveWeapon(p, 'christian', gun.uid, 'repair')).toBe(false);
    expect(serviceArchiveWeapon(p, 'wayward', gun.uid, 'temper')).toBe(false);
    p.rank = 8;
    expect(serviceArchiveWeapon(p, 'wayward', gun.uid, 'temper')).toBe(true);
    expect(p.silver).toBe(1600 - price.temper!.gold);
    expect(p.dust).toBe(30 - price.temper!.dust);
    expect(restoreWeaponItem(gun, 'wayward')).toMatchObject({ tier: 1, gun: { mag: 1, reserve: 3 } });
    expect(serviceArchiveWeapon(p, 'wayward', gun.uid, 'temper')).toBe(false);
    expect(serviceArchiveWeapon(p, 'wayward', gun.uid, 'repair')).toBe(true);
    expect(serviceArchiveWeapon(p, 'wayward', gun.uid, 'resupply')).toBe(true);
    expect(gun.weapon).toMatchObject({ tier: 1, durability: 100, gun: { mag: 1, reserve: WEAPONS.service_pistol.gun!.reserve } });
    expect(p.heroes.wayward.silver).toBe(150 - price.repair - price.resupply);
    expect(p.heroes.christian.silver).toBe(0);
    expect(serviceArchiveWeapon(p, 'wayward', gun.uid, 'repair')).toBe(false);
  });

  it('buys a named hero sidegrade with their Silver while sharing only an explicit exchange surplus', () => {
    const p = newProfile(1), offer = hordeGoods('natalie').find(g => g.id === 'form-natalie')!;
    p.heroes.natalie.silver = offer.price + 120;
    expect(buyHordeItem(p, 'christian', offer.id, { mode: 'archive' })).toBe(false);
    expect(buyHordeItem(p, 'natalie', offer.id, { mode: 'campaign' })).toBe(false);
    expect(buyHordeItem(p, 'natalie', offer.id, { mode: 'archive' })).toBe(true);
    expect(p.stash).toContainEqual(expect.objectContaining({ name: offer.name, owner: 'natalie', slot: 'attunement' }));
    expect(p.silver).toBe(250);
    expect(exchangeSilver(p, 'natalie', surplusHordeSilver(p, 'natalie'))).toBe(true);
    expect(p.heroes.natalie.silver).toBe(HORDE_SILVER_RESERVE);
    expect(p.silver).toBe(250 + 120 - HORDE_SILVER_RESERVE);
  });

  it('advances a low-rank order through its hero’s clears or floor contracts and awards exact owner, rarity and slot', () => {
    const p = newProfile(1), rng = new Rng(2);
    p.rank = 3; p.silver = 600;
    expect(orderCommission(p, 'hands', 'rare', 'kayfa')).toBe(false);
    expect(orderCommission(p, 'attunement', 'rare', 'natalie')).toBe(true);
    expect(tickCommissions(p, 15, rng, { hero: 'christian', rounds: 3, contracts: 1 })).toEqual([]);
    expect(tickCommissions(p, 15, rng, { hero: 'natalie', rounds: 1 })).toEqual([]);
    expect(p.commissions![0].runsLeft).toBe(3);
    expect(tickCommissions(p, 15, rng, { hero: 'natalie', rounds: 0, contracts: 1 })).toEqual([]);
    expect(tickCommissions(p, 15, rng, { hero: 'natalie', rounds: 2 })).toEqual([]);
    const [gear] = tickCommissions(p, 15, rng, { hero: 'natalie', rounds: 2 });
    expect(gear).toMatchObject({ rarity: 'rare', slot: 'attunement', owner: 'natalie', hero: 'natalie' });
    expect(p.stash).toContain(gear);
    expect(p.commissions).toEqual([]);
    expect(grantExtractionCommission(p, 'christian', 'body', 5, 15, rng)).toMatchObject({ rarity: 'uncommon', slot: 'body', owner: 'christian' });
    expect(grantExtractionCommission(p, 'wayward', 'head', 10, 25, rng)).toMatchObject({ rarity: 'rare', slot: 'head', owner: 'wayward' });
  });
});
