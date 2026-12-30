import type { Entity } from '../engine/ecs';
import { dist2, wrapAngle } from '../engine/math';
import { meleeImpactSeconds, type AttackPhases } from './combat-timing';
import { HEROES, type AttackDef, type HeroId } from './data/heroes';
import { liveAttackTiming, meleeProfile } from './player';
import type { Sim } from './sim';
import type { Actor, Player } from './types';

export const EXECUTION_REQUIRED_KILLS = 5;
export const EXECUTION_UNLOCK_LEVELS: Readonly<Record<HeroId, number>> = {
  christian: 5, wayward: 6, edmund: 7, natalie: 8, bard: 9,
  aseel: 10, kayfa: 11, stone: 12, amara: 13, walter: 14,
};

export interface ExecutionProgress { hero: HeroId; kills: number; hp: number; maxHp: number }
export interface ExecutionChain {
  hero: HeroId;
  started: number;
  targets: Entity[];
  index: number;
  time: number;
  contact: boolean;
  attack: AttackDef;
  timing: AttackPhases;
  reach: number;
  weaponSpeed: number;
  tier: number;
  companion: number;
}

export function getExecutionStatus(player: Player, heroLevel: number) {
  const requiredLevel = EXECUTION_UNLOCK_LEVELS[player.hero], unlocked = heroLevel >= requiredLevel;
  const kills = player.executionProgress?.hero === player.hero ? player.executionProgress.kills : 0;
  const maxTargets = 1 + Math.max(0, Math.min(3, Math.floor(meleeProfile(player).tier)));
  return { unlocked, requiredLevel, kills, requiredKills: EXECUTION_REQUIRED_KILLS, maxTargets, ready: unlocked && kills >= EXECUTION_REQUIRED_KILLS };
}

export function cancelExecution(player: Player) {
  if (!player.execution) return;
  delete player.execution;
  if (player.state === 'ability') { player.state = 'free'; player.t = 0; }
}

export function resetExecutionStreak(player: Player) {
  delete player.executionProgress;
  cancelExecution(player);
}

/** Cover HP losses that bypass the normal damage receivers, such as a binding tether. */
export function observeExecutionHealth(player: Player, actor: Actor) {
  const progress = player.executionProgress;
  if (!progress) return;
  if (player.hero !== progress.hero || actor.dead || actor.hp <= 0
    || actor.hp < progress.hp - 1e-6 && actor.hp / actor.maxHp < progress.hp / progress.maxHp - 1e-6) {
    resetExecutionStreak(player);
    return;
  }
  progress.hp = actor.hp; progress.maxHp = actor.maxHp;
}

export function recordExecutionKill(player: Player, actor: Actor) {
  if (actor.dead || actor.hp <= 0) return;
  observeExecutionHealth(player, actor);
  const kills = Math.min(EXECUTION_REQUIRED_KILLS, (player.executionProgress?.kills ?? 0) + 1);
  player.executionProgress = { hero: player.hero, kills, hp: actor.hp, maxHp: actor.maxHp };
}

export function canExecuteEnemy(sim: Sim, target: Entity) {
  const actor = sim.world.get(target, 'actor'), enemy = sim.world.get(target, 'enemy');
  return !!actor && !actor.dead && actor.hp > 0 && !!enemy && enemy.def.role !== 'boss'
    && enemy.def.id !== 'masked_eight' && enemy.state !== 'emerge' && sim.inLocalPlay(target);
}

function contactAllowed(sim: Sim, player: Player, target: Entity, range: number) {
  if (!canExecuteEnemy(sim, target)) return false;
  const t = sim.world.get(player.e, 'tf')!, enemy = sim.world.get(target, 'tf');
  if (!enemy || Math.abs(t.y - enemy.y) > 1.8) return false;
  const capsule = sim.world.get(target, 'actor')!.radius;
  return dist2(t.x, t.z, enemy.x, enemy.z) <= (range + capsule) ** 2 && sim.arena.grid.los(t.x, t.z, enemy.x, enemy.z, 1.2);
}

function strikeAttack(player: Player, index: number) {
  const lights = HEROES[player.hero].lights;
  return lights[index % lights.length];
}

function strikeTiming(player: Player, attack: AttackDef, speed: number, tier: number) {
  const timing = liveAttackTiming(player, attack, speed, tier);
  return { ...timing, r: timing.r * .6 };
}

function faceTarget(sim: Sim, player: Player, target: Entity) {
  const t = sim.world.get(player.e, 'tf')!, enemy = sim.world.get(target, 'tf')!;
  t.yaw = Math.atan2(enemy.x - t.x, enemy.z - t.z);
}

export function beginExecution(sim: Sim, player: Player, heroLevel: number, companion = -1, combatTier = player.tier) {
  const actor = sim.world.get(player.e, 'actor')!, transform = sim.world.get(player.e, 'tf')!;
  if (sim.phase === 'over' || actor.dead || actor.hp <= 0 || actor.stun > 0 || actor.bound > 0 || player.state !== 'free') return false;
  const ground = sim.arena.terrainHeight?.(transform.x, transform.z) ?? 0;
  if (transform.y > ground + .45 || Math.abs(transform.vy) > .8) return false;
  observeExecutionHealth(player, actor);
  const status = getExecutionStatus(player, heroLevel);
  if (!status.ready) return false;
  const weapon = meleeProfile(player), attack = strikeAttack(player, 0), range = attack.range * weapon.reach;
  const byDistance = (target: Entity) => {
    const enemy = sim.world.get(target, 'tf')!;
    return target === player.lockTarget ? -1 : dist2(transform.x, transform.z, enemy.x, enemy.z);
  };
  const targets = sim.enemiesNear(transform.x, transform.z, range)
    .filter(target => contactAllowed(sim, player, target, range))
    .sort((a, b) => byDistance(a) - byDistance(b))
    .slice(0, status.maxTargets);
  if (!targets.length) {
    sim.emit({ t: 'denied', reason: 'Execution needs an enemy in melee reach', ...(companion >= 0 ? { companionSlot: companion } : {}) });
    return false;
  }
  player.executionProgress!.kills = 0;
  player.execution = {
    hero: player.hero, started: sim.time, targets, index: 0, time: 0, contact: false, attack,
    timing: strikeTiming(player, attack, weapon.speed, combatTier), reach: weapon.reach,
    weaponSpeed: weapon.speed, tier: combatTier, companion,
  };
  player.state = 'ability'; player.t = 0; player.idleT = 0;
  player.bufLight = player.bufHeavy = player.bufDodge = 0;
  player.aiming = player.blockHeld = false; player.parryT = 99;
  faceTarget(sim, player, targets[0]);
  return true;
}

/** Resolve at most one authored contact in a tick, including slow-frame catch-up. */
export function advanceExecution(sim: Sim, player: Player, dt: number, dodge: boolean) {
  const chain = player.execution;
  if (!chain) return false;
  const actor = sim.world.get(player.e, 'actor')!, t = sim.world.get(player.e, 'tf')!;
  if (chain.hero !== player.hero || player.state !== 'ability' || dodge || actor.dead || actor.hp <= 0 || actor.stun > 0 || actor.bound > 0) {
    cancelExecution(player);
    return false;
  }
  const target = chain.targets[chain.index], { s, a, r } = chain.timing;
  chain.time += dt;
  if (!chain.contact && chain.time >= s) {
    // A large catch-up delta still renders this strike before any next target.
    chain.time = Math.min(chain.time, s + a * .5);
    chain.contact = true;
    const { attack } = chain, range = attack.range * chain.reach;
    sim.emit({ t: 'swing', heavy: true, x: t.x, z: t.z, yaw: t.yaw, range, arc: attack.arc, hero: player.hero, flame: player.flame });
    if (contactAllowed(sim, player, target, range)) {
      const victim = sim.world.get(target, 'tf')!;
      if (Math.abs(wrapAngle(Math.atan2(victim.x - t.x, victim.z - t.z) - t.yaw)) <= attack.arc * Math.PI / 360) {
        sim.damageEnemy(target, sim.world.get(target, 'actor')!.hp, {
          source: 'melee', kind: 'execution', heavy: true, ignoreBlock: true, fromX: t.x, fromZ: t.z,
          y: victim.y + 1.2, impactPause: meleeImpactSeconds(attack), hero: player.hero, companion: chain.companion,
        });
      }
    }
    return true;
  }
  if (chain.time < s + a + r) return true;
  while (++chain.index < chain.targets.length) {
    const attack = strikeAttack(player, chain.index), next = chain.targets[chain.index];
    if (!contactAllowed(sim, player, next, attack.range * chain.reach)) continue;
    chain.attack = attack;
    chain.timing = strikeTiming(player, attack, chain.weaponSpeed, chain.tier);
    chain.time = 0; chain.contact = false;
    faceTarget(sim, player, next);
    return true;
  }
  cancelExecution(player);
  return true;
}
