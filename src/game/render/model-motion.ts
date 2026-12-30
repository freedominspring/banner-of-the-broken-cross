// Presentation follows the authoritative simulation clock, including haste,
// hit-stop and pause. Authored weapon contact is at 38–48% of each action.
import type { Player, Enemy, Transform } from '../types';
import { HEROES } from '../data/heroes';
import { attackTiming } from '../player';
import type { ModelPoseOptions } from '../../engine/render/models';

/** Collision-resolved motion, including very slow walks and wall slides. */
export function hasGroundDisplacement(t: Pick<Transform, 'x'|'z'|'px'|'pz'>) {
  return Math.hypot(t.x-t.px,t.z-t.pz)>1e-5;
}

export function strikePhase(elapsed: number, startup: number, active: number, recovery: number) {
  const t = Math.max(0, elapsed);
  if (t < startup) return .38 * t / Math.max(.001, startup);
  if (t < startup + active) return .38 + .1 * (t - startup) / Math.max(.001, active);
  return Math.min(1, .48 + .52 * (t - startup - active) / Math.max(.001, recovery));
}
export function playerModelMotion(p: Player, moving: boolean, speed = HEROES[p.hero].speed, combat = false): { anim: string; options: ModelPoseOptions } {
  let anim = moving ? 'run' : combat || p.comboWindow > 0 ? 'ready' : 'idle'; const options: ModelPoseOptions = { cameraFade: true };
  switch (p.state) {
    case 'dead': anim = 'death'; break;
    case 'down': anim = 'downed'; break;
    case 'dodge': anim = 'dodge'; options.phase = p.t / .55; break;
    case 'hit': anim = 'hit'; options.phase = p.t / .28; break;
    case 'finisher': anim = 'finisher'; options.phase = p.t / .6; break;
    case 'attack': {
      const atk = p.attack;
      const index = atk ? HEROES[p.hero].lights.indexOf(atk) : 0;
      anim = atk && atk.kind !== 'light' ? 'heavy' : `light${Math.max(0, index) % 5 + 1}`;
      if (atk) { const timing = attackTiming(p, atk); options.phase = strikePhase(p.t, timing.s, timing.a, timing.r); options.token = `${atk.name}:${p.seq}`; options.trail = options.phase >= .30 && options.phase < .6; }
      break;
    }
    case 'ability': {
      const chain = p.execution;
      if (!chain) { anim = 'cast'; options.phase = p.t / .45; break; }
      const { s, a, r } = chain.timing;
      anim = `light${chain.index % HEROES[p.hero].lights.length + 1}`;
      options.phase = strikePhase(chain.time, s, a, r);
      options.token = `execution:${chain.started}:${chain.index}`;
      options.trail = options.phase >= .30 && options.phase < .6;
      break;
    }
    case 'charge': anim = 'charge'; break;
    case 'font': anim = 'font'; break;
    default:
      if (p.blockHeld) anim = p.parryT < .18 ? 'parry' : 'block';
      else if (p.mode !== 'melee' && (p.aiming || p.fireCd > -.4)) anim = p.mode === 'gun' ? 'shoot' : 'ranged';
  }
  const gun = p.spoils[p.gunSlot]?.gun;
  const meleePose = p.state === 'attack' || p.state === 'finisher' || !!p.execution || p.blockHeld;
  const weapon = p.mode === 'gun' && !meleePose ? p.spoils[p.gunSlot]?.def : (p.mode === 'melee' || meleePose) && p.meleeSlot >= 0 ? p.spoils[p.meleeSlot]?.def : undefined;
  if (weapon) {
    const group = weapon.cls === 'gun' ? weapon.gun?.cls ?? weapon.gun?.sound ?? 'rifle' : ({ blunt: 'staff', heavyBlunt: 'maul', heavySlash: 'sword', lightBlade: 'short', polearm: 'spear', thrown: weapon.id === 'oil_flasks' ? 'oil' : 'knives' } as Record<string, string>)[weapon.cls] ?? weapon.cls;
    options.attachment = `weapon_${['pistol','smg','rifle','shotgun','lmg','energy','short','sword','maul','staff','spear','bow','knives','oil'].includes(group) ? group : 'rifle'}`;
  }
  if (p.mode === 'gun' && gun && p.state === 'free') {
    if (gun.reloadT > 0) { anim = 'reload'; options.phase = 1 - gun.reloadT / gun.reloadDur; }
    else if (p.aiming || gun.cooldown > 0) { anim = 'shoot'; options.phase = Math.min(1, Math.max(0, -p.fireCd) / .24); options.token = `${gun.lastShot}`; }
  }
  if (anim === 'run') options.speed = Math.max(.5, Math.min(1.7, speed / HEROES[p.hero].speed));
  return { anim, options };
}
export function enemyModelMotion(en: Enemy, dead: boolean, moving: boolean) {
  const attack = en.def.role === 'ranged' ? 'ranged' : en.def.role === 'caster' ? 'cast' : 'attack';
  let anim = dead ? 'death' : en.knockbackT > 0 && en.state !== 'knockdown' ? 'knockback' : en.state === 'stagger' ? 'hit' : en.state === 'knockdown' ? 'downed' : moving ? 'run' : 'idle';
  const options: ModelPoseOptions = {};
  if (!dead && en.knockbackT <= 0) {
    if (en.state === 'windup' || en.state === 'aim') { anim = attack; options.phase = .38 * Math.max(0, 1 - en.t / (en.def.windup * (en.elite && en.state === 'windup' ? 1.15 : 1))); }
    else if (en.state === 'strike') { anim = attack; options.phase = .38 + .1 * Math.max(0, 1 - en.t / en.def.strikeTime); }
    else if (en.state === 'recover') { anim = attack; options.phase = Math.min(1, .48 + .52 * Math.max(0, 1 - en.t / en.def.recover)); }
  }
  options.trail = attack === 'attack' && options.phase !== undefined && options.phase >= .26 && options.phase < .7;
  return { anim, options };
}
