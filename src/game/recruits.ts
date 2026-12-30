// §6 recruit kits (#5–#10): ranged (§7 table), alt-fire, two abilities, ultimate and passive hooks for the Bard-prophet,
// Aseel, Kayfa, Stone, Amara and Walter World-Bender. Edmund's kit lives inline in guns.ts / player.ts. [TUNING] numbers.
import type { Sim } from './sim';
import type { Player, PlayerCommand } from './types';
import type { Entity } from '../engine/ecs';
import { spawnProj, acquire, muzzle, aimDir, payNativeSpell } from './guns';
import { meleeProfile, playerDamageMul } from './player';
import { dist2, wrapAngle } from '../engine/math';
import { magicLevelMultiplier } from './data/magic';
import { arcanaSpellDuration } from './data/spell-variants';
export const RECRUIT_KITS = ['bard', 'aseel', 'kayfa', 'stone', 'amara', 'walter'] as const;
export const isRecruitKit = (h: string) => (RECRUIT_KITS as readonly string[]).includes(h);
const fwd = (yaw: number): [number, number] => [Math.sin(yaw), Math.cos(yaw)];
function inCone(sim: Sim, x: number, z: number, yaw: number, r: number, half: number): Entity[] {
  return sim.enemiesNear(x, z, r).filter(e => { const t = sim.world.get(e, 'tf')!; return Math.abs(wrapAngle(Math.atan2(t.x - x, t.z - z) - yaw)) < half; });
}
/** move an enemy up to `dist` along (dx,dz), stopping short of walls */
export function foldEnemy(sim: Sim, e: Entity, dx: number, dz: number, dist: number) {
  const t = sim.world.get(e, 'tf')!; const l = Math.hypot(dx, dz) || 1; let k = dist;
  while (k > 0.5 && !sim.arena.grid.los(t.x, t.z, t.x + dx / l * k, t.z + dz / l * k, 0.6)) k -= 0.5;
  t.x += dx / l * k; t.z += dz / l * k; t.px = t.x; t.pz = t.z;
}
function blood(sim: Sim, frac: number) { const a = sim.playerActor; a.hp = Math.max(1, a.hp - a.maxHp * frac); sim.player.hurtFlash = 0.2; }
/** True only for a successfully paid cast: denied casts must not animate. */
export function recruitMagic(sim: Sim, p: Player, cmd: PlayerCommand, o: [number, number, number], d: [number, number, number], tgt: Entity, dm: number): boolean {
  const ult = p.ultT > 0;
  const markedFor = (seconds: number) => arcanaSpellDuration(seconds, sim.opts.heroAttributes.magic);
  switch (p.hero) {
    case 'bard': { // Lightning Down the Blade: fast bolt that chains to one more enemy; twice during a speed burst
      if (!payNativeSpell(sim, p, 'primary')) return false; p.fireCd = 0.3;
      const shots = p.hasteT > 0 ? 2 : 1;
      const spellRebate = { claimed: false };
      for (let i = 0; i < shots; i++) spawnProj(sim, o, [d[0] + (i ? 0.04 : 0), d[1], d[2]], 40, { kind: 'bolt', dmg: 18 * dm, radius: 0.3, homing: tgt, turn: 120, color: [0.7, 0.85, 1], knock: 0.5, chainTo: 1, spellRebate } as any);
      return true; }
    case 'aseel': // Silver Orb Shot: seeking orb that marks the wound
      if (!payNativeSpell(sim, p, 'primary')) return false; p.fireCd = 0.55;
      spawnProj(sim, o, d, 20, { kind: 'seeker', dmg: 22 * dm, radius: 0.4, homing: tgt, turn: 120, color: [0.85, 0.85, 0.95], knock: 0.6, life: 2, mark: markedFor(6) }); return true;
    case 'kayfa': { // Relay Beam: continuous; ramps on the same target
      if (!ult && !payNativeSpell(sim, p, 'primary')) return false; p.fireCd = 0.1;
      if (tgt >= 0 && tgt === p.beamTarget) p.beamRamp = Math.min(3, p.beamRamp + 0.08); else { p.beamTarget = tgt; p.beamRamp = 1; }
      spawnProj(sim, o, d, 60, { kind: 'thread', dmg: 4.5 * dm * p.beamRamp, radius: 0.2, homing: tgt, turn: 720, color: [0.6, 0.85, 1], knock: 0.05, life: 0.5, mark: markedFor(2) }); return true; }
    case 'stone': // Lamp glints: slow darts that expose weak points for 6s
      if (!payNativeSpell(sim, p, 'primary')) return false; p.fireCd = 0.45;
      spawnProj(sim, o, d, 18, { kind: 'seeker', dmg: 12 * dm, radius: 0.35, homing: tgt, turn: 160, color: [0.35, 0.55, 1], knock: 0.2, life: 2, mark: markedFor(6) }); return true;
    case 'amara': // Black Shard: silent, high crit, marks
      if (!payNativeSpell(sim, p, 'primary')) return false; p.fireCd = 0.5;
      spawnProj(sim, o, d, 34, { kind: 'knife', dmg: (sim.rng.chance(0.5) ? 2 : 1) * 26 * dm, radius: 0.25, homing: tgt, turn: 60, color: [0.1, 0.1, 0.12], knock: 0.3, mark: markedFor(8) }); return true;
    case 'walter': // Fold Bolt: folds the target 6m along the aim. 1% HP per cast
      if (!ult && !payNativeSpell(sim, p, 'primary')) return false; if (!ult) blood(sim, 0.01); p.fireCd = 0.5;
      spawnProj(sim, o, d, 26, { kind: 'chain', dmg: 14 * dm, radius: 0.4, homing: tgt, turn: 90, color: [0.8, 0.6, 1], knock: 0, fold: 6 } as any); return true;
  }
  return false;
}
/** alt-fire; true if handled */
export function recruitAlt(sim: Sim, p: Player, cmd: PlayerCommand, dm: number): boolean {
  const t = sim.playerTf; const o = muzzle(sim, p, cmd); const d = aimDir(cmd); const yaw = Math.atan2(d[0], d[2]); const [fx, fz] = fwd(yaw);
  switch (p.hero) {
    case 'bard': // Word of Heat: a fire line along the floor
      if (!payNativeSpell(sim, p, 'alternate')) { p.altCd = 0.3; return false; } p.altCd = 1.2;
      for (let i = 1; i <= 6; i++) sim.hazards.push({ spell:'bard:alternate', ownerHero: p.hero, ownerCompanion: -1, kind: 'fire', x: t.x + fx * i * 1.3, z: t.z + fz * i * 1.3, r: 1.1, life: 4, maxLife: 4, dps: 12 * dm * magicLevelMultiplier(sim.opts.heroLevel), team: 0 });
      sim.emit({ t: 'cast', kind: 'fire', x: t.x + fx * 3, y: 1, z: t.z + fz * 3 }); return true;
    case 'aseel': // Splitting Fist shockwave line
      if (!payNativeSpell(sim, p, 'alternate')) { p.altCd = 0.3; return false; } p.altCd = 1.4;
      for (const e of inCone(sim, t.x, t.z, yaw, 8, 0.3)) sim.damageEnemy(e, 20 * dm, { source: 'magic', knockdown: true, knock: 2, fromX: t.x, fromZ: t.z });
      sim.emit({ t: 'explosion', x: t.x + fx * 4, z: t.z + fz * 4, r: 2, color: [0.6, 0.5, 0.8] }); return true;
    case 'kayfa': // drop a relay lamp: reveals and slows inside 5m for 12s
      if (!payNativeSpell(sim, p, 'alternate')) { p.altCd = 0.3; return false; } p.altCd = 2;
      sim.hazards.push({ spell:'kayfa:alternate', kind: 'circle', x: t.x + fx * 2, z: t.z + fz * 2, r: 5, life: 12, maxLife: 12, dps: 0, team: 0, relay: true } as any); return true;
    case 'stone': // blue flare: reveal within 12m
      if (!payNativeSpell(sim, p, 'alternate')) { p.altCd = 0.3; return false; } p.altCd = 3;
      const seconds = arcanaSpellDuration(6, sim.opts.heroAttributes.magic);
      for (const e of sim.enemiesNear(t.x, t.z, 12)) sim.world.get(e, 'actor')!.reveal = Math.max(sim.world.get(e, 'actor')!.reveal, seconds);
      sim.emit({ t: 'cast', kind: 'reveal', x: t.x, y: 2, z: t.z }); return true;
    case 'amara': // Smoke Step: a short invisible dash
      p.altCd = 2.5; p.iframes = Math.max(p.iframes, 0.4); t.vx += fx * 14; t.vz += fz * 14; p.stealthT = Math.max(p.stealthT, 1.2);
      for (const e of sim.enemiesNear(t.x, t.z, 12)) sim.world.get(e, 'enemy')!.lostTarget = Math.max(sim.world.get(e, 'enemy')!.lostTarget, 1.2);
      sim.emit({ t: 'cast', kind: 'smoke', x: t.x, y: 1, z: t.z }); return true;
    case 'walter': { // Fold self: short teleport along the aim
      p.altCd = 1.6; if (p.ultT <= 0) blood(sim, 0.01); let k = 7; while (k > 0.5 && !sim.arena.grid.los(t.x, t.z, t.x + fx * k, t.z + fz * k, 0.6)) k -= 0.5;
      t.x += fx * k; t.z += fz * k; t.px = t.x; t.pz = t.z; p.iframes = Math.max(p.iframes, 0.25); sim.emit({ t: 'cast', kind: 'fold', x: t.x, y: 1, z: t.z }); return true; }
  }
  void o; return false;
}
/** abilities 0/1 (after the cost was paid); true if handled */
export function recruitAbility(sim: Sim, p: Player, which: 0 | 1): boolean {
  const t = sim.playerTf; const a = sim.playerActor; const [fx, fz] = fwd(t.yaw); const dm = playerDamageMul(sim, p); const mp = meleeProfile(p);
  switch (p.hero + which) {
    case 'bard0': p.hasteT = 4; sim.emit({ t: 'message', text: 'Superhuman speed' }); return true;
    case 'bard1': p.mercyShield = Math.max(p.mercyShield, 60); sim.emit({ t: 'message', text: 'The hidden plate over his heart' }); return true;
    case 'aseel0': for (const e of inCone(sim, t.x, t.z, t.yaw, 6, 0.7)) sim.damageEnemy(e, mp.dmg * 1.6 * dm, { source: 'magic', heavy: true, knockdown: true, knock: 3, fromX: t.x, fromZ: t.z });
      sim.emit({ t: 'explosion', x: t.x + fx * 3, z: t.z + fz * 3, r: 3, color: [0.6, 0.5, 0.8] }); sim.hitstop = 0.1; return true;
    case 'aseel1': p.mercyShield = Math.max(p.mercyShield, 50); for (const e of sim.enemiesNear(t.x, t.z, 10)) sim.world.get(e, 'enemy')!.lostTarget = 0; sim.emit({ t: 'message', text: 'The wardens hold' }); return true;
    case 'kayfa0': { const wards = sim.hazards.filter(h => (h as any).ward); if (wards.length >= 3) sim.hazards.splice(sim.hazards.indexOf(wards[0]), 1);
      sim.hazards.push({ spell:'kayfa:ability1', kind: 'circle', x: t.x + fx * 1.5, z: t.z + fz * 1.5, r: 7, life: 20, maxLife: 20, dps: 0, team: 0, ward: true, tick: 0 } as any); sim.emit({ t: 'message', text: `Relay Ward placed (${Math.min(3, wards.length + 1)}/3)` }); return true; }
    case 'kayfa1': { let k = 9; while (k > 0.5 && !sim.arena.grid.los(t.x, t.z, t.x + fx * k, t.z + fz * k, 0.6)) k -= 0.5; t.x += fx * k; t.z += fz * k; t.px = t.x; t.pz = t.z; p.iframes = 0.4; sim.emit({ t: 'cast', kind: 'fold', x: t.x, y: 1, z: t.z }); return true; }
    case 'stone0': { const tg = inCone(sim, t.x, t.z, t.yaw, 4, 0.6).sort((x, y) => dist2(sim.world.get(x, 'tf')!.x, sim.world.get(x, 'tf')!.z, t.x, t.z) - dist2(sim.world.get(y, 'tf')!.x, sim.world.get(y, 'tf')!.z, t.x, t.z))[0];
      t.vx += fx * 10; t.vz += fz * 10; if (tg !== undefined) { const rev = sim.world.get(tg, 'actor')!.reveal > 0; sim.damageEnemy(tg, mp.dmg * (rev ? 3 : 1.2) * dm, { source: 'melee', heavy: true, crit: rev, knock: 2, fromX: t.x, fromZ: t.z }); } sim.hitstop = 0.08; return true; }
    case 'stone1': for (const e of sim.enemiesNear(t.x, t.z, 9)) { const ea = sim.world.get(e, 'actor')!; ea.reveal = Math.max(ea.reveal, 6); ea.chill = Math.max(ea.chill, 6); } sim.emit({ t: 'cast', kind: 'reveal', x: t.x, y: 2, z: t.z }); return true;
    case 'amara0': p.stealthT = 4; p.nextHitMul = 2; for (const e of sim.enemiesNear(t.x, t.z, 16)) sim.world.get(e, 'enemy')!.lostTarget = Math.max(sim.world.get(e, 'enemy')!.lostTarget, 4); sim.emit({ t: 'message', text: 'She counts the exits' }); return true;
    case 'amara1': { const near = sim.enemiesNear(t.x, t.z, 14).sort((x, y) => dist2(sim.world.get(x, 'tf')!.x, sim.world.get(x, 'tf')!.z, t.x, t.z) - dist2(sim.world.get(y, 'tf')!.x, sim.world.get(y, 'tf')!.z, t.x, t.z))[0];
      if (near !== undefined) { p.markE = near; sim.world.get(near, 'actor')!.reveal = 99; sim.emit({ t: 'message', text: 'Marked with the Black Shard' }); } return true; }
    case 'walter0': { const px = t.x + fx * 3, pz = t.z + fz * 3; for (const e of sim.enemiesNear(t.x, t.z, 9)) { const et = sim.world.get(e, 'tf')!; foldEnemy(sim, e, px - et.x, pz - et.z, Math.max(0, Math.hypot(px - et.x, pz - et.z) - 0.8)); sim.world.get(e, 'actor')!.stun = Math.max(sim.world.get(e, 'actor')!.stun, 0.8); }
      sim.emit({ t: 'cast', kind: 'fold', x: px, y: 1, z: pz }); return true; }
    case 'walter1': blood(sim, 0.03); for (const e of sim.enemiesNear(t.x, t.z, 6)) { const ea = sim.world.get(e, 'actor')!; ea.bound = 0; sim.damageEnemy(e, mp.dmg * 1.4 * dm, { source: 'magic', ignoreBlock: true, fromX: t.x, fromZ: t.z }); }
      sim.breakTether('severed'); for (const pe of sim.world.query('proj')) { const pr = sim.world.get(pe, 'proj')!; if (pr.team === 1 && pr.kind === 'chain') sim.world.destroy(pe); } return true;
  }
  return false;
}
export function recruitUltimate(sim: Sim, p: Player) {
  const t = sim.playerTf;
  switch (p.hero) {
    case 'bard': { let n = 0; for (const e of sim.enemiesNear(t.x, t.z, 12)) { if (n < 2) { sim.world.get(e, 'actor')!.bound = 6; n++; } } for (const e of sim.enemiesNear(t.x, t.z, 6)) sim.damageEnemy(e, 40 * playerDamageMul(sim, p), { source: 'magic', stun: 0.6, fromX: t.x, fromZ: t.z });
      sim.emit({ t: 'message', text: 'He speaks the Library\'s name: the shelves close ranks', kind: 'big' }); break; }
    case 'aseel': sim.emit({ t: 'message', text: 'The third is your steward', kind: 'big' }); break;
    case 'kayfa': sim.emit({ t: 'message', text: 'Ninety heartbeats', kind: 'big' }); break;
    case 'stone': for (const e of sim.enemiesNear(t.x, t.z, 14)) sim.world.get(e, 'actor')!.reveal = Math.max(sim.world.get(e, 'actor')!.reveal, 10); sim.emit({ t: 'message', text: 'The story of the blue lamp', kind: 'big' }); break;
    case 'amara': p.stealthT = 8; p.ultT = 8; for (const e of sim.enemiesNear(t.x, t.z, 20)) sim.world.get(e, 'enemy')!.lostTarget = 8; sim.emit({ t: 'message', text: 'Every exit counted', kind: 'big' }); break;
    case 'walter': sim.emit({ t: 'message', text: 'Unfold', kind: 'big' }); break;
  }
}
/** per-frame upkeep: wards, Walter's unfold push, timers */
export function recruitTick(sim: Sim, p: Player, dt: number) {
  p.hasteT = Math.max(0, p.hasteT - dt); p.stealthT = Math.max(0, p.stealthT - dt);
  const t = sim.playerTf;
  if (p.hero === 'walter' && p.ultT > 0) for (const e of sim.enemiesNear(t.x, t.z, 7)) { const et = sim.world.get(e, 'tf')!; foldEnemy(sim, e, et.x - t.x, et.z - t.z, 4 * dt); }
  if (p.hero === 'kayfa') for (const h of sim.hazards as any[]) { if (!h.ward) continue; h.tick -= dt * (p.ultT > 0 ? 2 : 1); if (h.tick > 0) continue; h.tick = 0.7;
    const tg = sim.enemiesNear(h.x, h.z, h.r)[0]; if (tg !== undefined) { sim.damageEnemy(tg, 9 * playerDamageMul(sim, p), { source: 'magic', fromX: h.x, fromZ: h.z, knock: 0.2 }); const ea = sim.world.get(tg, 'actor')!; ea.reveal = Math.max(ea.reveal, 1.5); ea.chill = Math.max(ea.chill, 1); } }
  if (p.hero === 'kayfa') for (const h of sim.hazards as any[]) { if (!h.relay) continue; for (const e of sim.enemiesNear(h.x, h.z, h.r)) { const ea = sim.world.get(e, 'actor')!; ea.reveal = Math.max(ea.reveal, 0.5); ea.chill = Math.max(ea.chill, 0.5); } }
}
/** player → enemy damage modifiers for recruit passives. Called by sim.damageEnemy for player sources */
export function recruitDamageMod(sim: Sim, e: Entity, dmg: number, o: { source: string; fromX?: number; fromZ?: number }): { dmg: number; crit: boolean; execute: boolean; revealed: boolean; backstab: boolean } {
  const p = sim.player; const a = sim.world.get(e, 'actor')!; const en = sim.world.get(e, 'enemy')!; const t = sim.world.get(e, 'tf')!; let crit = false, execute = false;
  const revealed = a.reveal > 0; let backstab = false;
  if (o.fromX !== undefined && o.fromZ !== undefined) backstab = Math.abs(wrapAngle(Math.atan2(o.fromX - t.x, o.fromZ - t.z) - t.yaw)) > Math.PI * 0.6 || en.lostTarget > 0;
  switch (p.hero) {
    case 'stone': if (revealed && o.source === 'melee') { dmg *= 1.5; if (p.ultT > 0) { dmg *= 1.5; crit = true; } } break;
    case 'aseel': if (revealed) dmg *= 1.25; if (p.ultT > 0) a.reveal = Math.max(a.reveal, 3); break;
    case 'amara':
      if (e === p.markE) dmg *= 1.3;
      if (o.source === 'melee' && (backstab || p.ultT > 0)) { dmg *= 1.6; crit = true; if (!en.elite && en.def.role !== 'boss' && a.hp - dmg < a.maxHp * 0.4) execute = true; }
      if (p.nextHitMul > 1 && o.source === 'melee') { dmg *= p.nextHitMul; p.nextHitMul = 1; p.stealthT = 0; }
      break;
    case 'bard': if (o.source === 'melee') { p.bardHits++; if (p.bardHits % 3 === 0) { const other = sim.enemiesNear(t.x, t.z, 6).find(x => x !== e); if (other !== undefined) { sim.damageEnemy(other, dmg * 0.5, { source: 'magic', fromX: t.x, fromZ: t.z }); sim.emit({ t: 'cast', kind: 'lightning', x: t.x, y: 1.5, z: t.z }); } } } break;
  }
  return { dmg, crit, execute, revealed, backstab: backstab && o.source === 'melee' };
}
/** damage the recruit takes: Aseel's ultimate */
// v0.9 recruit parity knobs (§28.10): incoming-damage multiplier per hero, picked from bot playtests.
export const RECRUIT_TUNE: Record<'amara' | 'kayfa' | 'stone', { dr: number }> = { amara: { dr: 0.7 }, kayfa: { dr: 0.8 }, stone: { dr: 0.85 } };
export function recruitDefense(p: Player, dmg: number) {
  const k = (RECRUIT_TUNE as Record<string, { dr: number }>)[p.hero]; if (k) dmg *= k.dr;
  return p.hero === 'aseel' && p.ultT > 0 ? dmg * 0.6 : dmg;
}
/** movement speed multiplier */
export const recruitSpeed = (p: Player) => (p.hasteT > 0 ? 1.6 : 1) * (p.hero === 'amara' && p.stealthT > 0 ? 1.1 : 1);
