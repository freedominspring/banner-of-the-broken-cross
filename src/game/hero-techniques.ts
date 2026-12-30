import type { Entity } from '../engine/ecs';
import { dist2, wrapAngle } from '../engine/math';
import type { Companion } from './companions';
import type { HeroId } from './data/heroes';
import { signatureFor, type HeroSpecialization, type SignatureEffect } from './meta/hero-specializations';
import type { Sim } from './sim';
import type { Actor, Enemy, Player, RewardOwner, Transform } from './types';

const CHAIN_WINDOW = 4;
const RADIANCE_RETURN = 12;
const RADIANCE_COOLDOWN = 2;
const FLANK_RANGE = 2.5;
const FLANK_CUE_COOLDOWN = 0.2;

export const BLUE_CHAIN_MULTIPLIER = 1.2;
export const FLANK_SHOT_MULTIPLIER = 1.2;

type SpellFamily = 'thread' | 'burst';
interface ChainMark { family: SpellFamily; expiresAt: number }

export function natalieSpellFamily(kind?: string): SpellFamily | undefined {
  if (kind === 'thread' || kind === 'seeker') return 'thread';
  if (kind === 'palm' || kind === 'natalie_hand') return 'burst';
}

export function isFlankShot(target: Transform, originX: number | undefined, originZ: number | undefined) {
  if (originX === undefined || originZ === undefined) return false;
  const dx = originX - target.x, dz = originZ - target.z;
  return dx * dx + dz * dz >= FLANK_RANGE * FLANK_RANGE && dx * Math.sin(target.yaw) + dz * Math.cos(target.yaw) <= 0;
}

interface SignatureHit {
  source: 'melee' | 'gun' | 'magic' | 'other';
  kind?: string;
  riposte?: boolean;
  heavy?: boolean;
  fromX?: number;
  fromZ?: number;
  blueChain: boolean;
  flankShot: boolean;
  revealed: boolean;
  target: Transform;
  lostTarget: boolean;
}

export function isBackstabHit(hit: Pick<SignatureHit, 'source' | 'fromX' | 'fromZ' | 'target' | 'lostTarget'>) {
  if (hit.source !== 'melee' || hit.fromX === undefined || hit.fromZ === undefined) return false;
  const angle = Math.atan2(hit.fromX - hit.target.x, hit.fromZ - hit.target.z);
  return hit.lostTarget || Math.abs(wrapAngle(angle - hit.target.yaw)) > Math.PI * .6;
}

export function specializationForHit(hero: HeroId, choice: HeroSpecialization, hit: SignatureHit): SignatureEffect | undefined {
  if (hit.source === 'other') return;
  const signature = signatureFor(hero);
  let eligible: boolean;
  switch (signature.trigger) {
    case 'riposte': eligible = hit.source === 'melee' && hit.riposte === true && hit.kind === 'finisher'; break;
    case 'flank': eligible = hit.flankShot; break;
    case 'chain': eligible = hit.blueChain; break;
    case 'heavy': eligible = hit.source === 'melee' && hit.heavy === true && hit.kind !== 'finisher'; break;
    case 'magic': eligible = hit.source === 'magic'; break;
    case 'revealed': eligible = hit.revealed; break;
    case 'revealedMelee': eligible = hit.source === 'melee' && hit.revealed; break;
    case 'backstab': eligible = isBackstabHit(hit); break;
  }
  if (eligible) return signature.options[choice].effect;
}

const SPECIALIZATION_COOLDOWN = 3;
const REVEAL_RADIUS = 4;

export class HeroTechniques {
  private chainMarks = new WeakMap<Enemy, WeakMap<Player, ChainMark>>();
  private radianceReadyAt = new WeakMap<Player, number>();
  private flankCueReadyAt = new WeakMap<Player, number>();
  private specializationReadyAt = new WeakMap<Player, number>();
  private chainedTargets = new WeakMap<Enemy, Set<string>>();

  recordDistinctChain(target: Enemy, owner: RewardOwner) {
    let users = this.chainedTargets.get(target);
    if (!users) this.chainedTargets.set(target, users = new Set());
    const identity = `${owner.profileId ?? '#' + owner.companion}:${owner.hero}`;
    if (users.has(identity)) return false;
    users.add(identity);
    return true;
  }

  applySpecialization(sim: Sim, caster: Player, effect: SignatureEffect, entity: Entity, target: Actor, companion?: Companion) {
    if (effect.kind === 'damage' || (this.specializationReadyAt.get(caster) ?? 0) > sim.time) return;
    const amount = effect.amount;
    switch (effect.kind) {
      case 'focus':
        if (caster.focus >= caster.focusMax) return;
        caster.focus = Math.min(caster.focusMax, caster.focus + amount);
        break;
      case 'stamina': {
        const current = companion ? companion.combatStamina ?? 100 : caster.stamina;
        if (current >= 100) return;
        const restored = Math.min(100, current + amount);
        if (companion) companion.combatStamina = restored;
        else caster.stamina = restored;
        break;
      }
      case 'heal': {
        const actor = sim.world.get(caster.e, 'actor');
        if (!actor || actor.hp <= 0 || actor.hp >= actor.maxHp) return;
        actor.hp = Math.min(actor.maxHp, actor.hp + actor.maxHp * amount);
        break;
      }
      case 'slow':
        if (target.hp <= 0 || target.chill >= amount) return;
        target.chill = amount;
        break;
      case 'reveal':
        if (target.hp <= 0 || target.reveal >= amount) return;
        target.reveal = amount;
        break;
      case 'revealNearby': {
        const origin = sim.world.get(entity, 'tf')!;
        const targets = sim.enemiesNear(origin.x, origin.z, REVEAL_RADIUS).flatMap(near => {
          if (near === entity) return [];
          const position = sim.world.get(near, 'tf')!, actor = sim.world.get(near, 'actor')!;
          const distance = dist2(origin.x, origin.z, position.x, position.z);
          return actor.reveal < amount && distance <= REVEAL_RADIUS ** 2 && Math.abs(origin.y - position.y) < 2
            && sim.arena.grid.los(origin.x, origin.z, position.x, position.z, 1.2) ? [{ actor, distance }] : [];
        });
        if (!targets.length) return;
        for (const { actor } of targets.sort((a, b) => a.distance - b.distance).slice(0, 2)) actor.reveal = amount;
        break;
      }
    }
    this.specializationReadyAt.set(caster, sim.time + SPECIALIZATION_COOLDOWN);
  }

  completesChain(target: Enemy, caster: Player, family: SpellFamily, now: number) {
    const mark = this.chainMarks.get(target)?.get(caster);
    return !!mark && mark.expiresAt > now && mark.family !== family;
  }

  recordChainHit(target: Enemy, caster: Player, family: SpellFamily, now: number, completed: boolean) {
    let marks = this.chainMarks.get(target);
    if (completed) {
      marks?.delete(caster);
      if ((this.radianceReadyAt.get(caster) ?? 0) > now) return 0;
      const returned = Math.min(RADIANCE_RETURN, Math.max(0, caster.radianceMax - caster.radiance));
      if (returned > 0) {
        caster.radiance += returned;
        this.radianceReadyAt.set(caster, now + RADIANCE_COOLDOWN);
      }
      return returned;
    }
    if (!marks) this.chainMarks.set(target, marks = new WeakMap());
    marks.set(caster, { family, expiresAt: now + CHAIN_WINDOW });
    return 0;
  }

  allowFlankCue(caster: Player, now: number) {
    if ((this.flankCueReadyAt.get(caster) ?? 0) > now) return false;
    this.flankCueReadyAt.set(caster, now + FLANK_CUE_COOLDOWN);
    return true;
  }
}
