import type { HeroId } from './data/heroes';
import { gunHandling, gunTierMul, handlingScore, type GunStats, type WeaponDef } from './data/weapons';

export function weaponHandling(def: WeaponDef | undefined, hero: HeroId, rank: number, gunnery: number) {
  return gunHandling(handlingScore(rank, !!def?.affinity?.includes(hero), gunnery));
}

export const manualVentSeconds = (reloadMul: number) => 1.2 * reloadMul;
export const shellInsertSeconds = (reloadMul: number, first: boolean) => (first ? .25 : .45) * reloadMul;
export const emptyChamberSeconds = (reloadMul: number) => .5 * reloadMul;

export function reloadStartSeconds(gun: GunStats, reloadMul: number, empty: boolean, haste: boolean) {
  if (gun.perShell) return shellInsertSeconds(reloadMul, true);
  return gun.reload * (empty ? 1.27 : 1) * reloadMul * (haste ? .85 : 1);
}

export const gunBaseDamage = (gun: GunStats, tier: number, damageMul: number) => gun.dmg * gunTierMul(gun, tier) * damageMul;
export const gunFalloff = (range: number, distance: number) => distance > range ? Math.max(.5, 1 - (distance - range) / range) : 1;
