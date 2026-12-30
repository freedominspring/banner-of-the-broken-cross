import type { Sim } from './sim';
import type { GunState, Player } from './types';
import { weaponHandling } from './gun-tuning';

export const HORDE_AMMO_STATION_COST = 650;
export const HORDE_AMMO_STATION_NAME = 'Ammunition Station';

interface AmmoSlot { gun: GunState; magazine: number; reserve: number }

function ammoSlots(sim: Sim, buyer: Player): AmmoSlot[] {
  const options = sim.companions.find(c => c.nativeCaster === buyer)?.combatOptions ?? sim.opts;
  const slots: AmmoSlot[] = [];
  for (const spoil of buyer.spoils) {
    const gun = spoil?.gun, stats = gun?.def.gun;
    if (!gun || !stats || stats.heat || stats.projectile && stats.projectile !== 'arrow') continue;
    const handling = weaponHandling(gun.def, buyer.hero, options.rank, options.persistentBonus.gunnery);
    slots.push({ gun, magazine: stats.mag, reserve: Math.round(stats.reserve * handling.reserveMul) });
  }
  return slots;
}

export function hordeAmmoDenial(sim: Sim, buyer: Player): string | undefined {
  const slots = ammoSlots(sim, buyer);
  if (!slots.length) return 'Carry a firearm or bow first';
  if (slots.every(({ gun, magazine, reserve }) => gun.mag >= magazine && gun.reserve >= reserve)) return 'Ammunition already full';
}

export function collectHordeAmmo(sim: Sim, buyer: Player) {
  const needsReserve = ammoSlots(sim, buyer).filter(slot => slot.gun.reserve < slot.reserve);
  const selected = buyer.spoils[buyer.gunSlot]?.gun;
  const slot = needsReserve.find(item => item.gun === selected) ?? needsReserve[0];
  if (!slot) return;
  const rounds = Math.min(slot.reserve - slot.gun.reserve, Math.max(1, Math.ceil(slot.magazine / 4)));
  slot.gun.reserve += rounds;
  return { weapon: slot.gun.def.name, rounds, unit: slot.gun.def.gun?.projectile === 'arrow' ? 'arrow' : 'round' };
}

export function refillHordeAmmo(sim: Sim, buyer: Player) {
  for (const { gun, magazine, reserve } of ammoSlots(sim, buyer)) {
    if (gun.mag >= magazine && gun.reserve >= reserve) continue;
    gun.mag = Math.max(gun.mag, magazine);
    gun.reserve = Math.max(gun.reserve, reserve);
    gun.reloadT = gun.reloadDur = 0;
    gun.magIn = true; gun.reloadEmpty = gun.activeTried = false;
  }
}
