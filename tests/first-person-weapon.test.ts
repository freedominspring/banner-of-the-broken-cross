import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeModel } from '../src/engine/render/models';
import { WEAPONS } from '../src/game/data/weapons';
import { firstPersonFirearm, firstPersonWeaponMotion, splitFirstPersonFirearm } from '../src/game/render/first-person-weapon';
import type { GunState } from '../src/game/types';

function weapon(id: string, overrides: Partial<GunState> = {}): GunState {
  return { def: WEAPONS[id], mag: 0, reserve: 15, heat: 0, overheat: 0, reloadT: 0, reloadDur: 1, reloadEmpty: true,
    magIn: true, activeTried: false, bloom: 0, lastShot: -1000, shotIndex: 0, cooldown: 0, dmgBuff: 1, burstLeft: 0, tier: 0, first: true, ...overrides };
}

describe('first-person firearm art', () => {
  it.each(['pistol', 'smg', 'rifle', 'shotgun', 'energy'] as const)('uses the shipped %s attachment with the right live parts', kind => {
    const bytes = readFileSync(`assets/models/weapon_${kind}.b3d`);
    const model = decodeModel(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    const parts = splitFirstPersonFirearm(model, kind);
    expect(Object.values(parts).reduce((sum, part) => sum + part.length / 12, 0)).toBe(model.meta.vertices - (kind === 'shotgun' ? 324 : 0));
    expect(parts.body?.length).toBeGreaterThan(0);
    expect(parts.body?.every(Number.isFinite)).toBe(true);
    const barrel = parts.body?.filter((_, i) => i % 12 === 2);
    expect(Math.min(...barrel!)).toBeLessThan(kind === 'pistol' ? -.30 : -.60);
    expect(parts.magazine !== undefined).toBe(kind !== 'pistol' && kind !== 'shotgun');
    expect(parts.action !== undefined).toBe(kind === 'pistol' || kind === 'shotgun');
    expect(parts.coils !== undefined).toBe(kind === 'energy');
  });
  it('does not apply a firearms model to bows or thrown weapons', () => {
    expect(firstPersonFirearm(weapon('arc_repeater'))).toBe('energy');
    expect(firstPersonFirearm(weapon('throwing_knives'))).toBeUndefined();
  });
});

describe('first-person reload and firing pose', () => {
  it('removes and inserts a magazine according to current reload progress and real insertion', () => {
    const gun = weapon('service_pistol', { reloadT: .81, magIn: false });
    const oldMag = firstPersonWeaponMotion(gun, 5, 1);
    expect(oldMag.magazine[1]).toBeLessThan(-.19);
    gun.reloadT = .73;
    expect(firstPersonWeaponMotion(gun, 5, 1).magazineVisible).toBe(false);
    gun.reloadT = .5;
    const insertion = firstPersonWeaponMotion(gun, 5, 1);
    expect(insertion.magazineVisible).toBe(true);
    expect(insertion.magazine[1]).toBeGreaterThan(oldMag.magazine[1]);
    gun.magIn = true; gun.reloadT = .2;
    expect(firstPersonWeaponMotion(gun, 5, 1)).toMatchObject({ magazine: [0, 0, 0], chamber: 1 });
    gun.reloadT = 0;
    expect(firstPersonWeaponMotion(gun, 5, 1)).toMatchObject({ reloading: false, chamber: 0 });
    expect(gun).toMatchObject({ mag: 0, reserve: 15 });
  });
  it('shows per-shell insertion and a pump after both firing and chambering', () => {
    const gun = weapon('checkpoint_shotgun', { reloadT: .45, reloadDur: .6 });
    const first = firstPersonWeaponMotion(gun, 2, 1);
    gun.reloadT = .25;
    const later = firstPersonWeaponMotion(gun, 2, 1);
    expect(first.shell && later.shell).toBe(true);
    expect(later.shellTravel).toBeGreaterThan(first.shellTravel);
    gun.reloadT = 0;
    expect(firstPersonWeaponMotion(gun, 2, 1, .5)).toMatchObject({ shell: false, chamber: 1 });
    gun.lastShot = 2; gun.shotIndex = 1;
    expect(firstPersonWeaponMotion(gun, 2, 1).recoil).toBeGreaterThan(.5);
    expect(firstPersonWeaponMotion(gun, 2.24, 1).chamber).toBeGreaterThan(.7);
    expect(firstPersonWeaponMotion(gun, 2.6, 1).chamber).toBe(0);
  });
  it('animates energy venting from heat cooldown without using magazine reload', () => {
    const gun = weapon('arc_repeater', { overheat: .6, heat: 78 });
    expect(firstPersonWeaponMotion(gun, 5, 1.2)).toMatchObject({ vent: 1, reloading: false, shell: false });
    gun.overheat = 0;
    expect(firstPersonWeaponMotion(gun, 8, 1.2).vent).toBe(0);
  });
});
