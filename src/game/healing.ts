import { HEROES } from './data/heroes';
import type { Sim } from './sim';
import type { Player } from './types';

export const HEALING_WINDUP = .55;
export const HEALING_REPEAT = 1.1;
export const HEALING_MAX_RANK = 10;
const maxExperience = HEALING_MAX_RANK ** 2 - 1;

export function sanitizeHealingXp(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(maxExperience, Math.max(0, Math.floor(value))) : 0;
}

export function healingRank(experience: number) { return Math.floor(Math.sqrt(sanitizeHealingXp(experience) + 1)); }

export function healingFraction(experience: number) {
  return .10 + .08 * (healingRank(experience) - 1) / (HEALING_MAX_RANK - 1);
}

export function healingCastsToNextRank(experience: number) {
  const normalized = sanitizeHealingXp(experience), rank = healingRank(normalized);
  return rank >= HEALING_MAX_RANK ? 0 : (rank + 1) ** 2 - 1 - normalized;
}

export function healingResource(hero: Player['hero']) {
  return HEROES[hero].resource === 'radiance' ? { field: 'radiance', name: 'Radiance', cost: 35 } as const
    : { field: 'focus', name: 'Focus', cost: 20 } as const;
}

export function cancelHealingCast(player: Player) {
  if (player.healingStarted === undefined) return;
  delete player.healingStarted;
  if (player.state === 'ability') player.state = 'free';
}

export function healingPosePhase(player: Player, time: number): number | undefined {
  if (player.healingStarted === undefined || player.state !== 'ability') return;
  return Math.max(0, Math.min(1, (time - player.healingStarted) / HEALING_WINDUP));
}

export function beginHealingCast(sim: Sim, player: Player) {
  const actor = sim.world.get(player.e, 'actor');
  if (player.state !== 'free' || !actor || actor.dead || actor.hp <= 0 || actor.stun > 0 || actor.bound > 0
    || (player.healingReadyAt ?? -Infinity) > sim.time) return false;
  if (sim.silenced()) { sim.emit({ t: 'denied', reason: 'Silenced by a shadow chain: move toward the binder' }); return false; }
  const resource = healingResource(player.hero);
  if (player[resource.field] < resource.cost) { sim.emit({ t: 'denied', reason: `Healing needs ${resource.cost} ${resource.name}` }); return false; }
  player.healingStarted = sim.time;
  player.healingReadyAt = sim.time + HEALING_REPEAT;
  player.state = 'ability'; player.t = 0;
  player.blockHeld = false; player.aiming = false; player.adsT = 0;
  player.bufLight = player.bufHeavy = player.bufDodge = 0;
  player.castCharge = 0; delete player.castChargeSlot;
  player.interactT = 0; player.interactTarget = null;
  return true;
}

/** True while the cast claims this controller step, including the resolution step. */
export function advanceHealingCast(sim: Sim, player: Player, dodge: boolean) {
  const start = player.healingStarted;
  if (start === undefined) return false;
  const actor = sim.world.get(player.e, 'actor');
  if (dodge || player.state !== 'ability' || !actor || actor.dead || actor.hp <= 0 || actor.stun > 0 || actor.bound > 0 || sim.silenced()) {
    cancelHealingCast(player);
    return false;
  }
  if (sim.time - start < HEALING_WINDUP) return true;
  const { field, name, cost } = healingResource(player.hero);
  cancelHealingCast(player);
  if (player[field] < cost) { sim.emit({ t: 'denied', reason: `Healing needs ${cost} ${name}` }); return true; }

  const after = sanitizeHealingXp(player.healingXp + 1);
  const amount = Math.min(actor.maxHp - actor.hp, Math.round(actor.maxHp * healingFraction(player.healingXp)));
  player[field] -= cost;
  try { player.healingXp = sim.onHealingCast?.(player) ?? after; }
  catch {
    player[field] += cost;
    sim.emit({ t: 'denied', reason: 'Healing progress could not be saved' });
    return true;
  }
  actor.hp = Math.min(actor.maxHp, actor.hp + amount);
  player.idleT = 0;
  const at = sim.world.get(player.e, 'tf');
  if (at) sim.emit({ t: 'cast', kind: 'healing', x: at.x, y: at.y + 1.2, z: at.z });
  return true;
}
