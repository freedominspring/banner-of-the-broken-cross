import type { Actor } from './types';

const MAX_REGEN_ARCANA = 10;
const BASE_MAX_HP_FRACTION_PER_SECOND = 0.0002;
const MAX_HP_FRACTION_PER_POINT_SECOND = 0.00023;

export function arcanaHealthRegenFraction(arcana: number): number {
  const points = Number.isFinite(arcana) ? Math.max(0, Math.min(MAX_REGEN_ARCANA, Math.floor(arcana))) : 0;
  return BASE_MAX_HP_FRACTION_PER_SECOND + points * MAX_HP_FRACTION_PER_POINT_SECOND;
}

export function regenerateArcanaHealth(actor: Pick<Actor, 'team' | 'dead' | 'hp' | 'maxHp'>, arcana: number, dt: number) {
  if (actor.team !== 0 || actor.dead || actor.hp <= 0 || actor.hp >= actor.maxHp || !Number.isFinite(dt) || dt <= 0) return;
  actor.hp = Math.min(actor.maxHp, actor.hp + actor.maxHp * arcanaHealthRegenFraction(arcana) * dt);
}
