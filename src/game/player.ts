// Player controller: movement, ROTK-style melee (light/heavy strings, combos, charge), parry/block/dodge,
// hero kits (abilities, ultimates, unique verbs), finishers, mode switching. Ranged lives in guns.ts.
import { reviveCompanion, halfMoon } from './companions';
import { onPerfectParry, onPerfectDodge, onFinisher, circleSecs } from './talents';
import { isRecruitKit, recruitAbility, recruitUltimate, recruitTick, recruitDefense, recruitSpeed } from './recruits';
import type { Entity } from '../engine/ecs';
import { clamp, dist2, wrapAngle, turnToward } from '../engine/math';
import { HEROES, type AttackDef, type HeroId } from './data/heroes';
import { SIGNATURE_DMG, WEAPONS, isFirearm, tierMul } from './data/weapons';
import { LAMPS } from './data/lamps';
import type { Player, PlayerCommand, Spoil } from './types';
import { newPerfectState } from './types';
import type { Sim } from './sim';
import { stepRanged, rangedBusy, wantsGunShot, cancelSpellCharge } from './guns';
import { COMBAT_BUFFER_SECONDS, meleeDefenseReady, meleeImpactSeconds, meleePhases } from './combat-timing';
import { absorbHeroSpellWard } from './spell-wards';
import { advanceHealingCast, cancelHealingCast, sanitizeHealingXp } from './healing';
import { advanceExecution, beginExecution, observeExecutionHealth, resetExecutionStreak } from './execution';
import { stepBelt, applyRadialPick } from './belt';
import { newBelt } from './data/consumables';
import { magicLevelMultiplier } from './data/magic';
import { HERO_FORMS } from './data/hero-forms';
import { combatMoveForAttack } from './meta/combat-loadout';
import { combatMaxHp, parryWindowSeconds, resolveCombatStats, staminaRecoveryRate } from './combat-stats';
import { createWeaponItem, restoreWeaponItem, snapshotPlayerWeapons, type PersistentSpoil, type WeaponGrantOptions, type WeaponPickupGuard, type WeaponMode } from './meta/carried-weapons';

import { START_POS, START_YAW, ZONES } from './map';
export { START_POS };
export { tierMul } from './data/weapons';
/** §26.16 (v0.7): seconds at max Wrath before Consumed; Send Backs in a 10s window that also trigger it */
export const CONSUMED_AFTER = 5, CONSUMED_SENDBACKS = 3;

export function makePlayer(sim: Sim, hero: HeroId): Player {
  const e = sim.world.create();
  const start = sim.arena.startPos ?? START_POS; const yaw = sim.arena.startYaw ?? START_YAW;
  sim.world.add(e, 'tf', { x: start[0], y: 0, z: start[1], px: start[0], py: 0, pz: start[1], yaw, vx: 0, vy: 0, vz: 0 });
  const hp = combatMaxHp(hero, sim.opts, sim.opts.startRound <= 1 ? 1.25 : 1);
  sim.world.add(e, 'actor', { team: 0, hp, maxHp: hp, radius: 0.42, height: 2, flash: 0, hitstop: 0, knockX: 0, knockZ: 0, dead: false, deadT: 0, burn: 0, burnDps: 0, chill: 0, bound: 0, stun: 0, reveal: 0 });
  return sim.bindPerfectState(makePlayerState(sim, hero, e));
}

/** A native spell caster can share a companion's existing body without creating another actor. */
export function makePlayerState(sim: Sim, hero: HeroId, e: Entity): Player {
  const stats = resolveCombatStats(hero, sim.opts);
  const { focusMax, radianceMax } = stats;
  return {
    e, hero, state: 'free', t: 0, stamina: 100, staminaDelay: 0, winded: 0, focus: stats.startingFocus, focusMax, grief: 0,
    attack: null, chain: 0, seq: '', hitList: new Set(), comboWindow: 0, attackDmgMul: 1, chargeT: 0, bufLight: 0, bufHeavy: 0, bufDodge: 0,
    blockHeld: false, parryT: 99, blockT: 0, dodgeT: 0, dodgeDir: [0, 1], iframes: 0, perfectDodgeCd: 0, slowmo: 0,
    ...newPerfectState(), flame: 0, flameHits: 0, devour: 0, anchor: null, ultT: 0, healingXp: sanitizeHealingXp(sim.opts.healingXp),
    jest: 0, wrath: 0, mercyShield: 0, showman: 0, killsNoHit: 0, radiance: stats.startingRadiance, radianceMax, overloadFlash: 0, circle: 0,
    rubble: 6, tankards: 8, mode: 'melee', lastRanged: 'magic', meleeSlot: -1, gunSlot: 0, spoils: [null, null], signatureTier: 0,
    resGain: stats.persistentBonus.resGain, swapT: 0, aiming: false, adsT: 0, shoulder: 1, fireCd: 0, altCd: 0, lamps: [], interactT: 0, interactTarget: null, hasSlip: false, sparkCd: 0,
    downT: 0, lockTarget: -1, finisherTarget: -1, abilityName: '', speedMul: stats.moveSpeedMul, dmgTakenRecently: 0, hurtFlash: 0,
    lastHurtT: -99, plunge: false, castCharge: 0, mercyPts: 0, wrathPts: 0, wrathFullT: 0, consumed: false, numbT: 0, lastStandUsed: false, names: 0, hasteT: 0, stealthT: 0, nextHitMul: 1, markE: -1, beamTarget: -1, beamRamp: 1, bardHits: 0, holdT: 0, finisherAvail: -1, disarmAvail: -1,
    belt: newBelt(), beltSel: 0, healOverT: 0, saltT: 0, sendBacks: [], pingT: 0, pingX: 0, pingZ: 0, pingE: -1,
  };
}

export const resource = (p: Player) => (HEROES[p.hero].resource === 'radiance' ? p.radiance : p.focus);
export function spendResource(sim: Sim, p: Player, cost: number, spell = false): boolean {
  const lesson = spell ? sim.hordeLessons : undefined;
  const key = lesson ? sim.valorPool(sim.ownerForPlayer(p)) : '';
  const baseCost = cost;
  if (lesson) cost = lesson.spellPrice(key, sim.time, cost);
  if (p.hero === 'natalie') {
    if (p.ultT > 0) return true; // Until My Dying Breath: Radiance free
    if (p.radiance < cost) { sim.emit({ t: 'denied', reason: 'Not enough Radiance' }); return false; }
    p.radiance -= cost;
    lesson?.spellPaid(key, sim.time, baseCost, cost);
    return true;
  }
  if (p.focus < cost) { sim.emit({ t: 'denied', reason: 'Not enough Focus' }); return false; }
  p.focus -= cost;
  lesson?.spellPaid(key, sim.time, baseCost, cost);
  return true;
}
export function gainResource(p: Player, n: number) {
  n *= p.resGain;
  if (p.hero === 'natalie') p.radiance = Math.min(p.radianceMax, p.radiance + n * 1.2); else p.focus = Math.min(p.focusMax, p.focus + n);
}

/** active melee weapon profile */
export function meleeProfile(p: Player) {
  const sp = p.meleeSlot >= 0 ? p.spoils[p.meleeSlot] : null;
  if (sp && !sp.def.gun) {
    const aff = sp.def.affinity?.includes(p.hero) ? 1.15 : 1;
    return { name: sp.def.name, dmg: sp.def.dmg * aff * tierMul(sp.tier), speed: sp.def.speed, reach: sp.def.reach, def: sp.def, tier: sp.tier };
  }
  return { name: HEROES[p.hero].signature, dmg: SIGNATURE_DMG[p.hero] * tierMul(p.signatureTier), speed: 1, reach: 1, def: null, tier: p.signatureTier };
}
function damageMultiplier(sim: Sim, p: Player) {
  const a = sim.world.get(p.e, 'actor')!; let m = 1;
  if (a.hp < a.maxHp * 0.2) m *= 1.15; // Desperation
  if (p.hero === 'christian') m *= 1 + 0.08 * p.flame;
  if (p.wrath > 0) m *= 1.5;
  if (p.hero === 'natalie' && p.ultT > 0) m *= 1.3;
  return m;
}
export const playerDamageMul = damageMultiplier;
function attackSpeed(p: Player, perfectTier = p.tier) {
  let s = 1; if (perfectTier >= 2) s *= 1.1; if (p.lamps.includes('haste')) s *= 1.15; if (p.numbT > 0) s *= 0.8; return s; // numbT: Send Back costs −20% attack speed for 1s
}

function forwardOf(yaw: number): [number, number] { return [Math.sin(yaw), Math.cos(yaw)]; }

/** soft lock-on (§22.6): best target in 60° cone within 4m */
export function softTarget(sim: Sim, x: number, z: number, yaw: number, maxD = 4.5, cone = Math.PI / 3): Entity {
  let best = -1, bs = Infinity;
  for (const e of sim.enemiesNear(x, z, maxD)) {
    const t = sim.world.get(e, 'tf')!; const a = Math.atan2(t.x - x, t.z - z); const da = Math.abs(wrapAngle(a - yaw));
    if (da > cone) continue; const d = Math.sqrt(dist2(t.x, t.z, x, z)); const s = d + da * 3 + (e === sim.player.lockTarget ? -2 : 0);
    if (s < bs) { bs = s; best = e; }
  }
  return best;
}

// Use the same input buffer as native attacks, including inputs during heavy recovery.
function tryForm(sim: Sim, p: Player, cmd: PlayerCommand) {
  const form = HERO_FORMS[p.hero];
  if (!form || p.seq.length !== 2 || !form.sequence.startsWith(p.seq)) return false;
  const final = form.sequence[2];
  if ((final === 'L' ? p.bufLight : p.bufHeavy) <= 0) return false;
  const trained = combatMoveForAttack(sim.opts.combatLoadout, p.hero, sim.opts.heroLevel, form.attack.name);
  if (!trained && !sim.practiceForms) return false;
  if (p.stamina < (trained?.extraStamina ?? 8)) return false;
  if (!trained) { p.stamina -= 8; p.staminaDelay = Math.max(.6, p.staminaDelay); }
  p.bufLight = p.bufHeavy = 0;
  startAttack(sim, p, form.attack, final, cmd);
  p.seq = ''; p.chain = 0;
  sim.emit({ t: 'message', text: form.attack.name, cue: 'ui.form', kind: 'info' });
  return true;
}

function startAttack(sim: Sim, p: Player, atk: AttackDef, seqChar: string, cmd: PlayerCommand) {
  const t = sim.playerTf;
  const technique = combatMoveForAttack(sim.opts.combatLoadout, p.hero, sim.opts.heroLevel, atk.name);
  const nativeCost = atk.kind === 'heavy' ? 10 : 0;
  if (technique && p.stamina >= nativeCost + technique.extraStamina) {
    // Damage/cost only: retain the authored identity, contact window, geometry and movement.
    atk = { ...atk, dmg: atk.dmg * technique.damageMul };
    p.stamina -= technique.extraStamina; p.staminaDelay = Math.max(p.staminaDelay, 0.6);
  }
  p.state = 'attack'; p.t = 0; p.attack = atk; p.hitList.clear(); p.seq += seqChar; p.attackDmgMul = 1;
  p.attackPhases = liveAttackTiming(p, atk); p.attackImpactSpent = false;
  // facing: input direction, else camera; magnetize to soft target
  const mv = moveWorld(cmd); let yaw = Math.hypot(mv[0], mv[1]) > 0.2 ? Math.atan2(mv[0], mv[1]) : (p.lockTarget >= 0 ? t.yaw : cmd.camYaw);
  if (p.lockTarget >= 0 && sim.world.isAlive(p.lockTarget)) { const lt = sim.world.get(p.lockTarget, 'tf'); if (lt) yaw = Math.atan2(lt.x - t.x, lt.z - t.z); }
  const tgt = softTarget(sim, t.x, t.z, yaw);
  if (tgt >= 0) { const tt = sim.world.get(tgt, 'tf')!; const ta = Math.atan2(tt.x - t.x, tt.z - t.z); const strength = cmd.device === 'pad' ? 0.85 : 0.6; yaw = yaw + wrapAngle(ta - yaw) * strength; }
  t.yaw = yaw;
  p.stamina -= atk.kind === 'heavy' ? 10 : 0;
  // v0.9 Natalie kiting tool, "Reader's Step": Force Shove is briefly untouchable (a back-hop was tried and cost her rounds)
  if (p.hero === 'natalie' && atk.name === HEROES.natalie.heavy.name) p.iframes = Math.max(p.iframes, NAT_TUNE.stepIframes);
  p.idleT = 0;
}
/** v0.9 Natalie balance (§28.2, CEO-approved; chosen from bot playtests): Reader's Step iframes, Overload costs 2% HP and
 *  never takes her below 50%, the Lothen Circle's Radiance Ward absorbs 45. */
export const NAT_TUNE = { stepIframes: 0.35, overloadCost: 0.02, overloadFloor: 0.5, ward: 45 };
/** One Overload rule for every paid Radiance cast, including a human companion. */
export function applyNatalieOverload(sim: Sim, p: Player, radianceBeforeCast: number): number {
  if (p.hero !== 'natalie' || p.ultT > 0 || radianceBeforeCast <= 100) return 1;
  const a = sim.world.get(p.e, 'actor')!;
  const cost = Math.min(a.maxHp * NAT_TUNE.overloadCost, Math.max(0, a.hp - a.maxHp * NAT_TUNE.overloadFloor));
  a.hp -= cost;
  sim.stats.selfDamage += cost;
  p.overloadFlash = 0.4;
  return 1.5;
}

export function moveWorld(cmd: PlayerCommand): [number, number] {
  const yaw = cmd.moveYaw ?? cmd.camYaw;
  const f = forwardOf(yaw); const r: [number, number] = [-Math.cos(yaw), Math.sin(yaw)];
  return [r[0] * cmd.moveX + f[0] * cmd.moveY, r[1] * cmd.moveX + f[1] * cmd.moveY];
}

export function liveAttackTiming(p: Player, atk: AttackDef, weaponSpeed = meleeProfile(p).speed, perfectTier = p.tier) {
  // Agility is the sole persistent source of the base movement multiplier.
  const agility = Math.round((p.speedMul - 1) / 0.04);
  return meleePhases(atk, agility, attackSpeed(p, perfectTier) * weaponSpeed);
}

export function attackTiming(p: Player, atk: AttackDef) {
  return p.state === 'attack' && p.attack === atk && p.attackPhases ? p.attackPhases : liveAttackTiming(p, atk);
}

/** melee hit detection during active frames */
function meleeHits(sim: Sim, p: Player) {
  const atk = p.attack!; const t = sim.playerTf; const mp = meleeProfile(p);
  const ult = p.hero === 'christian' && p.ultT > 0;
  const reachBonus = sim.hordeLessons?.meleeReach(sim.valorPool(sim.ownerForPlayer(p)), sim.time) ?? 0;
  const range = atk.range * mp.reach + (p.hero === 'christian' ? 0.15 * p.flame : 0) + (ult ? 0.8 : 0) + reachBonus;
  const arc = ult || (p.tier >= 3 && atk.kind !== 'light') ? 360 : atk.arc * (mp.def?.sweep ? 1.3 : 1);
  const h = HEROES[p.hero];
  let any = false;
  for (const e of sim.enemiesNear(t.x, t.z, range)) {
    if (p.hitList.has(e)) continue;
    const et = sim.world.get(e, 'tf')!; const en = sim.world.get(e, 'enemy')!;
    const ang = Math.atan2(et.x - t.x, et.z - t.z); if (arc < 360 && Math.abs(wrapAngle(ang - t.yaw)) > (arc * Math.PI) / 360) continue;
    if (!sim.arena.grid.los(t.x, t.z, et.x, et.z, 1.2)) continue;
    p.hitList.add(e);
    let dmg = mp.dmg * atk.dmg * p.attackDmgMul * damageMultiplier(sim, p);
    let crit = sim.rng.chance(h.critChance + (p.tier >= 3 ? 0.05 : 0));
    if (en.ripostable > 0) { crit = true; dmg *= 1.5; }
    if (crit) dmg *= 1.5;
    if (mp.def?.bindingBonus && en.def.bodyless) dmg *= 1.5;
    const heavy = atk.kind !== 'light';
    const pause = p.attackImpactSpent ? 0 : meleeImpactSeconds(atk);
    const killed = sim.damageEnemy(e, dmg, { source: 'melee', crit, heavy, knock: atk.knock, fromX: t.x, fromZ: t.z, guardBreak: atk.guardBreak || mp.def?.guardBreak, knockdown: atk.knockdown || (heavy && mp.def?.knockdown), stun: atk.stun, kind: heavy ? 'heavy' : 'light', y: 1.2, impactPause: pause });
    if (mp.def?.bleed && !killed) sim.applyBurn(e, 3, 4, { hero: p.hero, companion: -1 }, 'melee');
    if (mp.def?.id === 'stone_dagger' && !killed) { const a2 = Math.atan2(et.x - t.x, et.z - t.z); const nx = et.x + Math.sin(a2) * 10, nz = et.z + Math.cos(a2) * 10; if (sim.arena.grid.solidAt(nx, nz) <= 0) { et.x = nx; et.z = nz; } sim.playerActor.hp -= sim.playerActor.maxHp * 0.02; }
    any = true;
    gainResource(p, 4); p.flameHits++; if (p.hero === 'christian' && p.flameHits >= 4) { p.flameHits = 0; p.flame = Math.min(4, p.flame + 1); }
    sim.addMeter(heavy ? 6 : 3);
    if (p.lamps.includes('spark') && p.sparkCd <= 0) { p.sparkCd = 30; chainLightning(sim, e, dmg * 0.6, 3); }
  }
  if (atk.kind !== 'light') clearBeads(sim, t.x + Math.sin(t.yaw) * 1.2, t.z + Math.cos(t.yaw) * 1.2, 2.0);
  if (any) {
    p.attackImpactSpent = true;
    p.idleT = 0;
  }
  // Natalie's wave combos also hit projectiles / push at long range (Sheet of Force)
}
export function chainLightning(sim: Sim, from: Entity, dmg: number, n: number) {
  let cur = from; const hit = new Set<Entity>([from]);
  for (let i = 0; i < n; i++) {
    const ct = sim.world.get(cur, 'tf'); if (!ct) break; let best = -1, bd = 25;
    for (const e of sim.enemiesNear(ct.x, ct.z, 5)) { if (hit.has(e)) continue; const t = sim.world.get(e, 'tf')!; const d = dist2(t.x, t.z, ct.x, ct.z); if (d < bd) { bd = d; best = e; } }
    if (best < 0) break; hit.add(best); const bt = sim.world.get(best, 'tf')!;
    sim.emit({ t: 'shot', gun: 'shock', sound: 'zap', ox: ct.x, oy: 1.2, oz: ct.z, ex: bt.x, ey: 1.2, ez: bt.z, tracer: true, color: [0.5, 0.8, 1], trauma: 0, ads: false, mag: 0, magMax: 0 });
    sim.damageEnemy(best, dmg, { source: 'magic', fromX: ct.x, fromZ: ct.z, stun: 0.3, noValor: true, kind: 'spell' }); cur = best;
  }
}

export function stepPlayer(sim: Sim, dt: number, cmd: PlayerCommand) {
  const p = sim.player; const t = sim.playerTf; const a = sim.playerActor; const h = HEROES[p.hero];
  a.flash = Math.max(0, a.flash - dt); p.hurtFlash = Math.max(0, p.hurtFlash - dt);
  // ---- down / dead
  if (p.state === 'down') {
    resetExecutionStreak(p);
    clearPlayerCombatInput(p);
    p.t += dt;
    p.downT -= dt; if (p.downT <= 0) { p.state = 'free'; a.hp = a.maxHp * 0.5; p.iframes = 2; sim.emit({ t: 'playerRevive' }); if (sim.opts.persistentBonus.reviveValor) sim.addValor(sim.opts.persistentBonus.reviveValor, sim.playerTf.x, sim.playerTf.z); sim.emit({ t: 'message', text: 'A remembered song pulls you up', kind: 'big' }); }
    return;
  }
  if (p.state === 'dead') { resetExecutionStreak(p); clearPlayerCombatInput(p); return; }
  // ---- buffers
  if (cmd.light && !rangedBusy(p, cmd)) p.bufLight = COMBAT_BUFFER_SECONDS; else p.bufLight -= dt;
  if (cmd.heavyPress && !rangedBusy(p, cmd)) p.bufHeavy = COMBAT_BUFFER_SECONDS; else p.bufHeavy -= dt;
  if (cmd.dodge) p.bufDodge = COMBAT_BUFFER_SECONDS; else p.bufDodge -= dt;
  if (!sim.impactPauseEnabled) a.hitstop = 0;
  if (a.hitstop > 0) { a.hitstop = Math.max(0, a.hitstop - dt); t.vx = t.vz = 0; return; }
  p.t += dt;
  if (cmd.blockPress) p.parryT = 0; else p.parryT += dt;
  p.blockHeld = cmd.blockHeld;
  // ---- resources
  p.staminaDelay -= dt; p.winded -= dt;
  if (p.staminaDelay <= 0 && !(p.blockHeld && p.state === 'free') && !(cmd.sprint && Math.hypot(cmd.moveX, cmd.moveY) > 0.1)) {
    const perk = sim.hordeFieldPerks?.bonus(sim.valorPool(sim.ownerForPlayer(p)), 'stamina') ?? 0;
    p.stamina = Math.min(100, p.stamina + staminaRecoveryRate(sim.opts.persistentBonus, p.winded <= 0) * (1 + perk) * dt);
  }
  if (p.stamina <= 0 && p.winded <= 0) { p.winded = 1.5; p.stamina = 0; }
  if (h.resource === 'radiance') p.radiance = Math.min(p.radianceMax, p.radiance + 4 * p.resGain * dt); else p.focus = Math.min(p.focusMax, p.focus + 2 * p.resGain * dt);
  recruitTick(sim, p, dt);
  p.perfectDodgeCd -= dt; p.iframes -= dt; p.sparkCd -= dt; p.devour -= dt; p.jest -= dt; p.wrath -= dt; p.mercyShield = Math.max(0, p.mercyShield - dt * 2); p.circle -= dt; p.overloadFlash -= dt; p.numbT -= dt;
  // Wayward: Consumed after 5s at max Wrath, or after 3 Send Backs within 10s (§26.16, v0.7); choosing Mercy clears it
  if (p.hero === 'wayward') { p.sendBacks = p.sendBacks.filter(ts => sim.time - ts <= 10); if (p.sendBacks.length >= CONSUMED_SENDBACKS && !p.consumed) p.wrathFullT = CONSUMED_AFTER; if (p.wrathPts >= 100 || p.wrathFullT >= CONSUMED_AFTER) { p.wrathFullT += dt; if (p.wrathFullT >= CONSUMED_AFTER && !p.consumed) { p.consumed = true; p.sendBacks = []; sim.emit({ t: 'message', text: 'Consumed: Valor gain stops until you choose Mercy', kind: 'warn' }); } } else p.wrathFullT = 0; }
  p.dmgTakenRecently = Math.max(0, p.dmgTakenRecently - dt * 10);
  if (p.ultT > 0) { p.ultT -= dt; if (p.hero === 'christian') p.flame = 4; if (p.ultT <= 0) sim.emit({ t: 'message', text: `${h.ultimate.name} fades` }); }
  if (p.anchor) { p.anchor.t -= dt; if (p.anchor.t <= 0) p.anchor = null; }
  // meter drain when idle (§4.6)
  p.idleT += dt; if (p.idleT > 5 && sim.phase === 'combat') sim.addMeter(-p.meter * 0.05 * dt);
  sim.stats.meterTimeInTier[p.tier] += dt;
  // ---- max hp from Ward Lamp
  const maxHp = combatMaxHp(p.hero, sim.opts, sim.opts.startRound <= 1 ? 1.25 : 1, p.lamps.includes('ward') ? 1.6 : 1);
  if (a.maxHp !== maxHp) { const ratio = a.hp / a.maxHp; a.maxHp = maxHp; a.hp = Math.min(maxHp, Math.max(a.hp, ratio * maxHp)); }
  if (advanceHealingCast(sim, p, cmd.dodge)) {
    p.bufLight = p.bufHeavy = p.bufDodge = 0;
    p.fireCd -= dt; p.altCd -= dt;
    p.blockHeld = false; p.parryT = 99;
    t.vx = t.vz = 0;
    return;
  }
  observeExecutionHealth(p, a);
  if (advanceExecution(sim, p, dt, cmd.dodge) || cmd.execution && !cmd.dodge && beginExecution(sim, p, sim.opts.heroLevel)) {
    p.bufLight = p.bufHeavy = p.bufDodge = 0;
    p.fireCd -= dt; p.altCd -= dt;
    p.blockHeld = false; p.parryT = 99;
    t.vx = t.vz = 0;
    return;
  }

  // ---- lock-on
  if (cmd.lockOn) {
    if (p.lockTarget >= 0) p.lockTarget = -1;
    else { p.lockTarget = softTarget(sim, t.x, t.z, cmd.camYaw, 20, Math.PI / 4); }
  }
  if (p.lockTarget >= 0) { const la = sim.world.get(p.lockTarget, 'actor'); if (!la || la.dead) p.lockTarget = la ? softTarget(sim, t.x, t.z, cmd.camYaw, 12, Math.PI / 2) : -1; }

  // ---- mode switching (§4.10 / §22.2–22.3)
  modeSwitching(sim, p, cmd, dt); stepBelt(sim, p, cmd, dt);

  const mv = moveWorld(cmd); const mlen = Math.min(1, Math.hypot(mv[0], mv[1]));
  const chillMul = ((sim.arena.zones ?? ZONES)[sim.arena.grid.zoneAt(t.x, t.z)]?.chill ? 0.85 : 1);
  let speed = h.speed * p.speedMul * recruitSpeed(p) * (p.tier >= 1 ? 1.05 : 1) * (p.lamps.includes('haste') ? 1.15 : 1) * chillMul;
  const sprinting = cmd.sprint && mlen > 0.3 && p.stamina > 0 && !p.aiming && !cmd.aim && p.state === 'free' && !wantsGunShot(p, cmd, sim.time);
  if (sprinting) { speed *= 1.4; p.stamina -= 10 * dt; p.staminaDelay = 0.6; }

  // ---- finisher / riposte (Interact) has priority over purchases
  p.finisherAvail = findFinisherTarget(sim, p.hero, t);
  // Wayward Disarm riposte: parry → hold Interact (§5.2)
  p.disarmAvail = p.hero === 'wayward' ? findRipostable(sim) : -1;
  p.holdT = cmd.interactHeld ? p.holdT + dt : 0;
  if (p.disarmAvail >= 0 && cmd.interactHeld && p.holdT >= 0.4 && p.state === 'free') { p.holdT = -9999; doDisarm(sim, p, p.disarmAvail); cmd.interactPress = false; }
  else if (cmd.interactPress && (p.state === 'free' || (p.state === 'attack' && p.t > 0.1))) {
    const ft = p.finisherAvail;
    if (ft >= 0) { performFinisher(sim, p, ft); onFinisher(sim); cmd.interactPress = false; cmd.light = false; p.bufLight = 0; }
  }
  const ground = groundHeight(sim, t.x, t.z, sim.playerActor.radius, t.y);
  const grounded = t.y <= ground + 0.02;
  // Jump (§26.1): short hop ~1m. Space / pad A
  if (cmd.jump && grounded && (p.state === 'free' || p.state === 'attack' && p.t > 0.2) && !p.aiming) { t.vy = 6.4; if (p.state === 'attack') p.state = 'free'; p.plunge = false; }
  // Light in the air = downward strike
  if (!grounded && t.y > ground + 0.35 && p.bufLight > 0 && p.state === 'free' && !p.plunge && p.mode === 'melee') { p.bufLight = 0; p.plunge = true; t.vy = Math.min(t.vy, -12); sim.emit({ t: 'swing', heavy: true, x: t.x, z: t.z, yaw: t.yaw, range: 2.4, arc: 360, hero: p.hero, flame: p.flame }); }
  if (p.plunge && grounded) { p.plunge = false; plungeImpact(sim, p); }

  // ---- dodge (cancels from most states, §4.3/§4.4)
  const canDodgeCancel = p.state === 'free' || p.state === 'charge' || (p.state === 'attack' && p.attack && meleeDefenseReady(p.t, attackTiming(p, p.attack), p.hitList.size > 0)) || p.state === 'ability';
  if (p.bufDodge > 0 && canDodgeCancel && p.stamina >= 10 && p.state !== 'finisher' && p.state !== 'font') {
    p.bufDodge = p.bufLight = p.bufHeavy = 0; p.state = 'dodge'; p.t = 0; p.stamina -= 20; p.staminaDelay = 0.6; if (p.stamina < 0) p.stamina = 0;
    const dir = mlen > 0.2 ? [mv[0] / mlen, mv[1] / mlen] : [-Math.sin(cmd.camYaw), -Math.cos(cmd.camYaw)];
    p.dodgeDir = [dir[0], dir[1]]; t.yaw = Math.atan2(dir[0], dir[1]); p.aiming = false; p.seq = ''; p.chain = 0;
    sim.emit({ t: 'dodge', perfect: false });
    if (p.lamps.includes('veil')) for (const e of sim.enemiesNear(t.x, t.z, 12)) { const en = sim.world.get(e, 'enemy')!; en.lostTarget = Math.max(en.lostTarget, 1); }
  }

  let vx = 0, vz = 0;
  switch (p.state) {
    case 'free': {
      // block (hold)
      const blocking = p.blockHeld && p.stamina > 0;
      // abilities & ultimate
      if (tryAbilities(sim, p, cmd)) break;
      // melee input
      if (p.comboWindow > 0 && !rangedBusy(p, cmd) && tryForm(sim, p, cmd)) break;
      if (p.bufHeavy > 0 && !rangedBusy(p, cmd)) {
        p.bufHeavy = 0; p.seq = p.comboWindow > 0 ? p.seq : '';
        if (p.hero === 'wayward' && sprinting) { startAttack(sim, p, h.combos.SH, 'H', cmd); p.seq = ''; break; }
        const combo = h.combos[p.seq + 'H'];
        if (combo) { startAttack(sim, p, combo, 'H', cmd); break; }
        p.state = 'charge'; p.chargeT = 0; p.t = 0; break;
      }
      if (p.bufLight > 0 && !rangedBusy(p, cmd)) {
        p.bufLight = 0; if (p.comboWindow <= 0) { p.seq = ''; p.chain = 0; }
        const idx = Math.min(p.chain, h.lights.length - 1);
        const combo = h.combos[p.seq + 'L'];
        if (combo && combo.kind === 'light') startAttack(sim, p, combo, 'L', cmd); else startAttack(sim, p, h.lights[idx], 'L', cmd);
        p.chain = idx + 1; break;
      }
      p.comboWindow -= dt;
      let ms = speed * (blocking ? 0.45 : 1) * (p.aiming ? aimMoveMul(p) : 1) * (p.devour > 0 ? 0.5 : 1);
      vx = mv[0] * ms; vz = mv[1] * ms;
      const faceAim = cmd.firstPerson || (cmd.moveYaw === undefined ? p.aiming || p.fireCd > -0.4 : cmd.aim);
      if (faceAim) t.yaw = turnToward(t.yaw, cmd.camYaw, 20 * dt);
      else if (p.lockTarget >= 0) { const lt = sim.world.get(p.lockTarget, 'tf'); if (lt) t.yaw = turnToward(t.yaw, Math.atan2(lt.x - t.x, lt.z - t.z), 12 * dt); }
      else if (mlen > 0.1) t.yaw = turnToward(t.yaw, Math.atan2(mv[0], mv[1]), 14 * dt);
      break;
    }
    case 'charge': {
      p.chargeT += dt; vx = mv[0] * speed * 0.25; vz = mv[1] * speed * 0.25;
      if (mlen > 0.1) t.yaw = turnToward(t.yaw, Math.atan2(mv[0], mv[1]), 6 * dt);
      if (!cmd.heavyHeld || p.chargeT >= 1.2) {
        const c = Math.min(1, p.chargeT / 1.2);
        let atk = { ...h.heavy }; if (c > 0.5) atk.guardBreak = true;
        const summonOk = sim.time - p.lastHurtT >= 0.5 && sim.playerActor.hp >= sim.playerActor.maxHp * 0.25; // "answers a deliberate summons, not panic" (§26.15)
        if (p.hero === 'christian' && p.chargeT >= 0.45 && p.chargeT <= 0.68 && !summonOk) sim.emit({ t: 'message', text: 'The sword will not answer panic', kind: 'info' });
        if (p.hero === 'christian' && p.chargeT >= 0.45 && p.chargeT <= 0.68 && summonOk) { atk = { ...atk, name: 'Summon Strike', dmg: atk.dmg * 2 / 1.0, hitstop: 0.12, knockdown: true }; sim.emit({ t: 'message', text: 'Summon Strike!', kind: 'info' }); }
        startAttack(sim, p, atk, 'H', cmd); p.attackDmgMul = 1 + 0.6 * c;
      }
      break;
    }
    case 'attack': {
      const atk = p.attack!; const tm = attackTiming(p, atk);
      // Whoosh/trail at the visible weapon strike, never during anticipation.
      if (p.t >= tm.s && p.t - dt < tm.s) sim.emit({ t: 'swing', heavy: atk.kind !== 'light', x: t.x, z: t.z, yaw: t.yaw, range: atk.range * meleeProfile(p).reach, arc: atk.arc, hero: p.hero, flame: p.flame });
      // lunge forward during startup+active (stops at target)
      if (p.t < tm.s + tm.a) {
        let lunge = atk.lunge; const tgt = softTarget(sim, t.x, t.z, t.yaw, 3, 0.6);
        if (tgt >= 0) { const tt = sim.world.get(tgt, 'tf')!; const d = Math.sqrt(dist2(tt.x, tt.z, t.x, t.z)); if (d < 1.3 && atk.lunge < 10) lunge = 0; }
        const f = forwardOf(t.yaw); vx = f[0] * lunge; vz = f[1] * lunge;
      }
      if (p.t >= tm.s && p.t < tm.s + tm.a) meleeHits(sim, p);
      if (atk.wave && p.t >= tm.s && p.t - dt < tm.s) sheetOfForce(sim, p, atk);
      // chain / combo / cancel window (recovery)
      if (p.t >= tm.s + tm.a) {
        if ((p.blockHeld || p.parryT === 0) && meleeDefenseReady(p.t, tm, p.hitList.size > 0)) { p.state = 'free'; p.comboWindow = 0.4; break; }
        if (tryForm(sim, p, cmd)) break;
        if (p.bufHeavy > 0) { const combo = h.combos[p.seq + 'H']; if (combo) { p.bufHeavy = 0; startAttack(sim, p, combo, 'H', cmd); break; } if (p.seq.endsWith('L') || p.seq === '') { p.bufHeavy = 0; p.state = 'charge'; p.chargeT = 0; break; } }
        if (p.bufLight > 0 && atk.kind === 'heavy' && p.seq === 'H' && HERO_FORMS[p.hero]?.sequence === 'HLH'
          && (sim.practiceForms || combatMoveForAttack(sim.opts.combatLoadout, p.hero, sim.opts.heroLevel, HERO_FORMS[p.hero].attack.name))) {
          p.bufLight = 0; p.chain = 1; startAttack(sim, p, h.lights[0], 'L', cmd); break;
        }
        if (p.bufLight > 0 && atk.kind === 'light') {
          const idx = p.chain; if (idx < h.lights.length) {
            p.bufLight = 0;
            const combo = h.combos[p.seq + 'L'];
            if (combo && combo.kind === 'light') startAttack(sim, p, combo, 'L', cmd); else startAttack(sim, p, h.lights[idx], 'L', cmd);
            p.chain = idx + 1; break;
          }
        }
        if (tryAbilities(sim, p, cmd)) break;
      }
      if (p.t >= tm.s + tm.a + tm.r) { p.state = 'free'; p.comboWindow = 0.35; if (p.chain >= h.lights.length) { p.chain = 0; p.seq = ''; } }
      break;
    }
    case 'dodge': {
      const T = 0.55; const k = p.t < 0.35 ? 1 : Math.max(0, 1 - (p.t - 0.35) / 0.2);
      vx = p.dodgeDir[0] * 8.2 * k; vz = p.dodgeDir[1] * 8.2 * k;
      p.iframes = p.t >= 0.03 && p.t <= 0.3 ? 0.02 : p.iframes;
      if (p.t >= T) { p.state = 'free'; }
      break;
    }
    case 'hit': { vx = 0; vz = 0; if (p.t >= 0.28) p.state = 'free'; break; }
    case 'finisher': { if (p.t >= 0.6) { p.state = 'free'; p.iframes = 0.2; } p.iframes = Math.max(p.iframes, 0.05); break; }
    case 'ability': { vx = mv[0] * speed * 0.3; vz = mv[1] * speed * 0.3; if (p.t >= 0.45) p.state = 'free'; break; }
    case 'font': {
      vx = 0; vz = 0; const ch = sim.fontChannel;
      if (ch) { // §26.6 Tier III relight: 3s channel, no attack/block/dodge; releasing Interact cancels with a full refund
        ch.t += dt; if (!cmd.interactHeld) sim.cancelFontChannel('released');
        else if (ch.t >= ch.dur) { sim.fontChannel = null; ch.apply(); p.state = 'free'; }
      } else if (p.t >= 1.2) p.state = 'free';
      break;
    }
  }

  // ---- ranged (guns + magic)
  stepRanged(sim, p, dt, cmd);

  // ---- integrate movement with knockback & collision
  const kdec = Math.exp(-10 * dt);
  a.knockX *= kdec; a.knockZ *= kdec;
  t.vx = vx + a.knockX; t.vz = vz + a.knockZ;
  let nx = t.x + t.vx * dt, nz = t.z + t.vz * dt; const x0 = t.x, z0 = t.z;
  // vertical: jump + gravity, standing on / vaulting low props (reading tables)
  t.vy -= 18 * dt; t.y += t.vy * dt;
  const out = { x: 0, z: 0, hit: false }; sim.arena.grid.collide(nx, nz, a.radius, out, t.y + 0.05);
  const gh = groundHeight(sim, out.x, out.z, a.radius, t.y); if (t.y <= gh) { t.y = gh; t.vy = 0; }
  t.x = out.x; t.z = out.z;
  // enemy bodies push the player (soft)
  for (const e of sim.enemiesNear(t.x, t.z, 1.2)) {
    const et = sim.world.get(e, 'tf')!; const ea = sim.world.get(e, 'actor')!; const dx = t.x - et.x, dz = t.z - et.z; const d = Math.hypot(dx, dz); const md = a.radius + ea.radius;
    if (d < md && d > 1e-4) { const push = (md - d) * 0.5; t.x += (dx / d) * push; t.z += (dz / d) * push; }
  }
  sim.arena.grid.collide(t.x, t.z, a.radius, out, t.y + 0.05); t.x = out.x; t.z = out.z;
  // the windows are the horde's way in, never the player's way out: no climbing onto or through a barricade
  // (playtest soft-lock: Edmund vaulted the 1.2 m barricade and stood in the window where nothing could reach him)
  if (inBarricade(sim, t.x, t.z, a.radius * 0.6)) { if (!inBarricade(sim, x0, z0, a.radius * 0.6)) { t.x = x0; t.z = z0; } else { const th = nearestBarricade(sim, t.x, t.z); if (th) { t.x = th.inner[0]; t.z = th.inner[1]; } } }
}
function inBarricade(sim: Sim, x: number, z: number, r: number) {
  for (const th of sim.arena.thresholds) { const [x0, z0, x1, z1] = th.barricade; if (x + r > x0 && x - r < x1 && z + r > z0 && z - r < z1) return true; }
  return false;
}
function nearestBarricade(sim: Sim, x: number, z: number) {
  let best: (typeof sim.arena.thresholds)[number] | null = null, bd = Infinity;
  for (const th of sim.arena.thresholds) { const cx = (th.barricade[0] + th.barricade[2]) / 2, cz = (th.barricade[1] + th.barricade[3]) / 2; const d = (cx - x) ** 2 + (cz - z) ** 2; if (d < bd) { bd = d; best = th; } }
  return best;
}
/** highest walkable surface under a circle that is at or below the feet (+step) */
export function groundHeight(sim: Sim, x: number, z: number, r: number, footY: number) {
  const g = sim.arena.grid; let h = sim.arena.terrainHeight?.(x, z) ?? 0;
  for (const [ox, oz] of [[0, 0], [r * 0.7, 0], [-r * 0.7, 0], [0, r * 0.7], [0, -r * 0.7]]) { const s = g.solidAt(x + ox, z + oz); if (s > 0 && s < 1.3 && s <= footY + 0.25) h = Math.max(h, s); }
  return h;
}

function aimMoveMul(p: Player) {
  if (p.lastRanged === 'magic') return 0.7; const g = p.spoils[p.gunSlot]?.def.gun; if (!g) return 0.7;
  return g.cls === 'pistol' ? 0.7 : g.cls === 'smg' || g.cls === 'energy' ? 0.62 : 0.55;
}

function sheetOfForce(sim: Sim, p: Player, atk: AttackDef) {
  if (atk.cost && !spendResource(sim, p, atk.cost)) return; // heavy cast (35 Radiance)
  const t = sim.playerTf; sim.emit({ t: 'cast', kind: 'sheet', x: t.x, y: 1.2, z: t.z });
  for (const e of sim.enemiesNear(t.x, t.z, atk.range)) {
    if (p.hitList.has(e)) continue; const et = sim.world.get(e, 'tf')!; const ang = Math.atan2(et.x - t.x, et.z - t.z);
    if (Math.abs(wrapAngle(ang - t.yaw)) > (atk.arc * Math.PI) / 360) continue; p.hitList.add(e);
    sim.damageEnemy(e, meleeProfile(p).dmg * atk.dmg * damageMultiplier(sim, p), { source: 'magic', heavy: true, knock: atk.knock, fromX: t.x, fromZ: t.z, stun: atk.stun, kind: 'wave' });
    const en = sim.world.get(e, 'enemy'); if (en) en.lastHitBy = 'wave';
  }
  sim.hitstop = Math.max(sim.hitstop, 0.06);
}

export function findFinisherTarget(sim: Sim, hero: HeroId, t: { x: number; z: number }): Entity {
  let best = -1, bd = 9;
  for (const e of sim.enemiesNear(t.x, t.z, 2.8)) {
    const en = sim.world.get(e, 'enemy')!; const a = sim.world.get(e, 'actor')!;
    const strikeLine = hero === 'natalie' && (a.reveal > 0 || a.bound > 0) && (en.def.bodyless || a.bound > 0) && en.def.role !== 'boss'; // Strike the Line (§26.17)
    const ok = strikeLine || (en.state === 'knockdown' && en.finisherT > 0) || en.ripostable > 0 || ((en.elite || en.def.id === 'masked_eight') && a.hp < a.maxHp * 0.15 && (en.state === 'stagger' || a.stun > 0));
    if (!ok) continue; const et = sim.world.get(e, 'tf')!; const d = dist2(et.x, et.z, t.x, t.z); if (d < bd) { bd = d; best = e; }
  }
  return best;
}
function findRipostable(sim: Sim): Entity {
  const t = sim.playerTf; for (const e of sim.enemiesNear(t.x, t.z, 2.8)) { const en = sim.world.get(e, 'enemy')!; if (en.ripostable > 0 && !en.disarmed) return e; } return -1;
}
/** Wayward's Disarm riposte: "caught the stranger's sword arm". Disarms (−70% damage for 8s) and fills Mercy */
function doDisarm(sim: Sim, p: Player, e: Entity) {
  const en = sim.world.get(e, 'enemy')!; const et = sim.world.get(e, 'tf')!; en.disarmed = 8; en.ripostable = 0; en.state = 'stagger'; en.t = 1.0;
  p.mercyPts = Math.min(100, p.mercyPts + 25); p.state = 'finisher'; p.t = 0.2; sim.addMeter(15);
  sim.emit({ t: 'finisher', x: et.x, z: et.z }); sim.emit({ t: 'message', text: 'Disarmed', kind: 'info' });
}
function plungeImpact(sim: Sim, p: Player) {
  const t = sim.playerTf; const dmg = meleeProfile(p).dmg * 1.4 * damageMultiplier(sim, p);
  for (const e of sim.enemiesNear(t.x, t.z, 2.4)) sim.damageEnemy(e, dmg, { source: 'melee', heavy: true, knock: 1.6, fromX: t.x, fromZ: t.z, knockdown: true, kind: 'heavy', y: 0.8 });
  clearBeads(sim, t.x, t.z, 2.8);
  sim.emit({ t: 'explosion', x: t.x, z: t.z, r: 2.4, color: [0.6, 0.55, 0.5] }); sim.hitstop = Math.max(sim.hitstop, 0.08);
}
/** Bead-Thrower lies: a stomp (heavy or plunge) clears them */
export function clearBeads(sim: Sim, x: number, z: number, r: number) {
  const n = sim.hazards.length; sim.hazards = sim.hazards.filter(h => !(h.kind === 'bead' && dist2(h.x, h.z, x, z) < (r + h.r) * (r + h.r)));
  if (sim.hazards.length < n) sim.emit({ t: 'message', text: 'The false futures shatter', kind: 'info' });
}
export function performFinisher(sim: Sim, p: Player, e: Entity, companionSlot?: number) {
  const t = sim.world.get(p.e, 'tf')!; const et = sim.world.get(e, 'tf')!; const en = sim.world.get(e, 'enemy')!; const a = sim.world.get(e, 'actor')!;
  p.state = 'finisher'; p.t = 0; p.iframes = 0.7; t.yaw = Math.atan2(et.x - t.x, et.z - t.z);
  const riposte = en.ripostable > 0 && en.state !== 'knockdown';
  const strikeLine = p.hero === 'natalie' && (a.reveal > 0 || a.bound > 0) && en.state !== 'knockdown' && !riposte;
  // Strike the Line executes a revealed servant; anything else bound takes heavy damage
  const dmg = strikeLine ? (en.def.bodyless ? a.hp + 1 : meleeProfile(p).dmg * 5 * damageMultiplier(sim, p)) : riposte ? meleeProfile(p).dmg * 4 * damageMultiplier(sim, p) : a.hp + 1;
  if (strikeLine) sim.emit({ t: 'message', text: 'Strike the Line', kind: 'info' });
  sim.hitstop = Math.max(sim.hitstop, 0.15);
  sim.emit({ t: 'finisher', x: et.x, z: et.z, riposte, companionSlot });
  sim.damageEnemy(e, dmg, { source: 'melee', crit: true, heavy: true, knock: 1.5, fromX: t.x, fromZ: t.z, ignoreBlock: true, kind: 'finisher', y: 0.6, riposte, companion: companionSlot });
  const pa = sim.world.get(p.e, 'actor')!; pa.hp = Math.min(pa.maxHp, pa.hp + pa.maxHp * 0.03);
  sim.onHordeCombat?.(sim.rewardOwner(p.hero, companionSlot), { finishers: 1 });
  sim.addMeter(20, p.hero, companionSlot); sim.stats.finishers++; sim.roundFinishers++; en.ripostable = 0;
  if (a.dead && (en.elite || en.def.id === 'masked_eight')) sim.stats.loot.push('elite_finisher_roll');
}

export function clearPlayerCombatInput(p: Player) {
  p.bufLight = p.bufHeavy = p.bufDodge = 0;
  cancelSpellCharge(p);
  cancelHealingCast(p);
  for (const spoil of p.spoils) if (spoil?.gun) {
    delete spoil.gun.fireBufferedUntil;
    spoil.gun.burstLeft = 0;
  }
}

/** Also used by Horde P2; selection changes no ownership or ammunition. */
export function modeSwitching(sim: Sim, p: Player, cmd: PlayerCommand, dt: number) {
  const mode = p.mode, ranged = p.lastRanged, gunSlot = p.gunSlot, meleeSlot = p.meleeSlot;
  p.swapT = Math.max(0, p.swapT - dt);
  const guns = [0, 1].filter(i => p.spoils[i]?.gun) as (0 | 1)[];
  const hasGun = guns.length > 0;
  const swapTime = (to: 'gun' | 'magic' | 'melee') => {
    if (to === 'magic' || to === 'melee') return 0.15; const g = p.spoils[p.gunSlot]?.def.gun; return g?.swap ?? 0.3;
  };
  const setRanged = (r: 'gun' | 'magic') => { if (r !== p.lastRanged) { p.lastRanged = r; p.swapT = swapTime(r); drawEvent(sim, p); } };
  if (cmd.cycleMode !== 0) {
    const order: ('melee' | 'gun' | 'magic')[] = hasGun ? ['melee', 'gun', 'magic'] : ['melee', 'magic'];
    let i = order.indexOf(p.mode); if (i < 0) i = 0; i = (i + (cmd.cycleMode > 0 ? 1 : order.length - 1)) % order.length;
    p.mode = order[i]; if (p.mode !== 'melee') setRanged(p.mode); else p.swapT = 0.15;
    if (p.mode === 'gun' && !p.spoils[p.gunSlot]?.gun) p.gunSlot = guns[0];
  }
  if (cmd.quickSwap) { if (p.mode === 'melee') { p.mode = p.lastRanged === 'gun' && hasGun ? 'gun' : 'magic'; setRanged(p.mode as any); p.swapT = swapTime(p.mode as any); } else { p.mode = 'melee'; p.swapT = 0.15; } }
  if (cmd.swapInMode) {
    if (p.mode === 'melee') swapMeleeWeapon(sim, p);
    else if (p.mode === 'gun' && guns.length === 2) { p.gunSlot = p.gunSlot === 0 ? 1 : 0; p.swapT = swapTime('gun'); drawEvent(sim, p); }
  }
  if (cmd.swapMelee) swapMeleeWeapon(sim, p);
  if (cmd.radialPick) { const r = applyRadialPick(p, cmd.radialPick); if (r) {
    if (r.melee !== undefined) p.meleeSlot = r.melee as -1 | 0 | 1;
    if (r.mode === 'gun') { p.gunSlot = r.gunSlot as 0 | 1; setRanged('gun'); p.mode = 'gun'; p.swapT = swapTime('gun'); drawEvent(sim, p); }
    else if (r.mode === 'magic') { setRanged('magic'); p.mode = 'magic'; p.magicSelection = r.magicSelection; p.swapT = swapTime('magic'); }
    else { p.mode = 'melee'; p.swapT = 0.15; } } }
  if (cmd.cycleRanged) { // pad: Gun A → Gun B → Magic (skips empty)
    const cycle: ('g0' | 'g1' | 'm')[] = [...guns.map(g => (g === 0 ? 'g0' : 'g1') as 'g0' | 'g1'), 'm'];
    const cur = p.lastRanged === 'magic' ? 'm' : p.gunSlot === 0 ? 'g0' : 'g1'; let i = cycle.indexOf(cur); i = (i + 1) % cycle.length;
    const n = cycle[i]; if (n === 'm') setRanged('magic'); else { p.gunSlot = n === 'g0' ? 0 : 1; p.lastRanged = 'gun'; p.swapT = swapTime('gun'); drawEvent(sim, p); }
    if (p.mode !== 'melee') p.mode = p.lastRanged;
  }
  if (p.mode === 'gun' && !hasGun) { p.mode = 'magic'; p.lastRanged = 'magic'; }
  if (p.lastRanged === 'gun' && !hasGun) p.lastRanged = 'magic';
  if (p.mode !== mode || p.lastRanged !== ranged || p.gunSlot !== gunSlot || p.meleeSlot !== meleeSlot) clearPlayerCombatInput(p);
}
function swapMeleeWeapon(sim: Sim, p: Player) {
  const melee = [0, 1].filter(i => p.spoils[i] && !p.spoils[i]!.gun) as (0 | 1)[];
  const order: (-1 | 0 | 1)[] = [-1, ...melee]; let i = order.indexOf(p.meleeSlot); i = (i + 1) % order.length; p.meleeSlot = order[i];
  sim.emit({ t: 'draw', weapon: meleeProfile(p).name, first: false, gun: false }); p.swapT = 0.15;
}
function drawEvent(sim: Sim, p: Player) {
  if (p.lastRanged === 'gun') { const s = p.spoils[p.gunSlot]; if (s?.gun) { sim.emit({ t: 'draw', weapon: s.def.name, first: s.gun.first, gun: true }); s.gun.first = false; } }
  else sim.emit({ t: 'draw', weapon: 'magic', first: false, gun: false });
}

/** Acquire one actual weapon. Guard rejects before ANY player/slot mutation.
 * Parent world/catalogue callers retain their pickup when this returns false. */
export function giveWeapon(sim: Sim, p: Player, id: string, options: WeaponGrantOptions = {}): boolean {
  if (!Object.hasOwn(WEAPONS, id) || sim.opts.noHordeFirearms && isFirearm(id)) return false;
  const def = WEAPONS[id], mode: WeaponMode = sim.arena.campaignCell ? 'campaign' : 'horde';
  const campaign = mode === 'campaign' ? { mission: Number((sim as Sim & { missionId?: number }).missionId ?? 1), reward: `weapon:${id}`, essential: false } : undefined;
  const incoming = options.item ?? createWeaponItem(id, p.hero, { reserveMul: def.gun ? handlingFor(sim, p, id).reserveMul : 1, campaign });
  if (!incoming || incoming.weapon?.id !== id) return false;
  // Re-selecting a carried UID uses restoreCarriedWeapons, never re-grants the
  // stale ground-item snapshot into a second slot or refills an active gun.
  if (p.spoils.some(spoil => (spoil as PersistentSpoil | null)?.inventoryUid === incoming.uid)) return false;
  // Never edit a ground/stored item's metadata during a rejected insertion.
  const item = { ...incoming, affixes: incoming.affixes.map(a => ({ ...a })), weapon: incoming.weapon && { ...incoming.weapon, ...(incoming.weapon.gun ? { gun: { ...incoming.weapon.gun } } : {}) } };
  const sp = restoreWeaponItem(item, p.hero, sim.time, mode); if (!sp) return false;
  let slot = p.spoils.findIndex(s => s === null);
  if (slot < 0) slot = def.gun ? (p.spoils[p.gunSlot]?.gun ? p.gunSlot : p.spoils.findIndex(s => !!s?.gun) >= 0 ? p.spoils.findIndex(s => !!s?.gun) : 0) : (p.meleeSlot >= 0 ? p.meleeSlot : p.spoils.findIndex(s => !s?.gun) >= 0 ? p.spoils.findIndex(s => !s?.gun) : 0);
  if (slot > 1 || slot < 0) return false;
  item.weapon!.heldSlot = slot as 0 | 1;
  const guard = (sim as Sim & { onWeaponPickup?: WeaponPickupGuard }).onWeaponPickup;
  const replacedUid = (p.spoils[slot] as PersistentSpoil | null)?.inventoryUid;
  if (guard && guard({ player: p, item, slot: slot as 0 | 1, mode, equipped: snapshotPlayerWeapons(p, sim.time), replacedUid, source: options.source ?? 'grant' }) !== 'accepted') {
    sim.emit({ t: 'denied', reason: 'Weapon not inserted: make space in this character’s carried inventory.' }); return false;
  }
  p.spoils[slot] = sp;
  if (def.gun) { p.gunSlot = slot as 0 | 1; p.lastRanged = 'gun'; if (p.mode !== 'melee' || sp.gun!.first) p.mode = 'gun'; p.swapT = def.gun.swap ?? 0.3; drawEvent(sim, p); p.fireCd = 0; }
  else { p.meleeSlot = slot as 0 | 1; p.mode = 'melee'; sim.emit({ t: 'draw', weapon: def.name, first: true, gun: false }); }
  if (p.meleeSlot >= 0 && p.spoils[p.meleeSlot]?.gun) p.meleeSlot = -1;
  return true;
}

/** Paid racks/desks use this instead of spend()+giveWeapon(). A full/rejected
 * carry or throwing guard refunds the entire price; caller emits purchase only
 * on true. It does not affect handling, damage, physics or refill mechanics. */
export function purchaseWeapon(sim: Sim, p: Player, id: string, cost = WEAPONS[id]?.cost, options: WeaponGrantOptions = {}): boolean {
  if (!Object.hasOwn(WEAPONS,id) || sim.opts.noHordeFirearms && isFirearm(id) || !Number.isSafeInteger(cost) || cost < 0) return false;
  const owner = sim.ownerForPlayer(p);
  if (!sim.spend(cost, owner)) return false;
  let accepted = false;
  try { accepted = giveWeapon(sim,p,id,{...options,source:options.source??'rack'}); return accepted; }
  finally { if (!accepted) sim.refundValor(cost, owner); }
}
import { handlingFor } from './guns';

// ---------------------------------------------------------------- abilities / ultimates (§5)
function tryAbilities(sim: Sim, p: Player, cmd: PlayerCommand): boolean {
  const h = HEROES[p.hero]; const t = sim.playerTf; const a = sim.playerActor;
  if (cmd.ultimate) {
    if (p.tier < 3) { sim.emit({ t: 'denied', reason: 'Ultimate needs a Perfect Valor Meter' }); return false; }
    p.meter = 0; p.tier = 0; sim.emit({ t: 'tier', tier: 0 }); p.ultT = p.hero === 'wayward' ? 8 : 10; p.state = 'ability'; p.t = 0;
    sim.emit({ t: 'ability', name: h.ultimate.name, hero: p.hero }); sim.emit({ t: 'bark', trigger: 'ultimate', speaker: p.hero }); sim.hitstop = 0.12;
    sim.emit({ t: 'spellFx', id: p.hero + ':ultimate', x: t.x, y: t.y + 1.2, z: t.z });
    if (p.hero === 'wayward') sim.hazards.push({ spell: 'wayward:ultimate', ownerHero: p.hero, ownerCompanion: -1, kind: 'road', x: t.x + Math.sin(t.yaw) * 1.5, z: t.z + Math.cos(t.yaw) * 1.5, r: 6, life: 8, maxLife: 8, dps: 0, team: 0, yaw: t.yaw, len: 12 });
    if (isRecruitKit(p.hero)) recruitUltimate(sim, p);
    if (p.hero === 'edmund') { let n = 0; sim.arena.thresholds.forEach((th, ti) => { if (th.segments < th.maxSegments && (th.inner[0] - t.x) ** 2 + (th.inner[1] - t.z) ** 2 < 14 * 14) { n += th.maxSegments - th.segments; sim.setBarricade(ti, th.maxSegments); sim.emit({ t: 'barricade', ti, segments: th.maxSegments, repaired: true }); } }); sim.stats.repairs += n; sim.emit({ t: 'message', text: `The List of Names: ${n} segments rebuilt, half damage for 10s`, kind: 'big' }); }
    if (p.hero === 'natalie') { sim.breakTether('rally'); for (const c of sim.companions) if (c.state === 'downed') reviveCompanion(sim, c, 1); // downed companions revive instantly (§5.3)
      sim.emit({ t: 'message', text: 'Until my dying breath! (+30% damage, immune to fear, charm and voice)', kind: 'big' }); } // §26.17 rally, no reveal
    return true;
  }
  const which = cmd.ability1 ? 0 : cmd.ability2 ? 1 : -1; if (which < 0) return false;
  if (sim.silenced()) { sim.emit({ t: 'denied', reason: 'Silenced by a shadow chain: move toward the binder' }); return false; }
  // Wayward: Grief full → ability1 = Mercy, ability2 = Wrath (§5.2)
  if (p.hero === 'wayward' && p.grief >= 100) {
    p.grief = 0; p.state = 'ability'; p.t = 0;
    sim.emit({ t: 'spellFx', id: p.hero + ':ability' + (which + 1), x: t.x, y: t.y + 1.2, z: t.z });
    if (which === 0) { a.hp = Math.min(a.maxHp, a.hp + a.maxHp * 0.3); p.mercyShield = 40 + p.mercyPts * 0.4; p.mercyPts = 0; p.wrathPts = 0; p.wrathFullT = 0; p.sendBacks = []; if (p.consumed) { p.consumed = false; sim.emit({ t: 'message', text: 'Mercy: no longer Consumed' }); } sim.emit({ t: 'ability', name: 'Mercy', hero: p.hero }); }
    else { p.wrath = 8 + p.wrathPts * 0.04; sim.emit({ t: 'ability', name: 'Wrath', hero: p.hero }); }
    return true;
  }
  const ab = h.abilities[which as 0 | 1]; let cost = ab.cost;
  if (p.hero === 'christian' && which === 1 && p.anchor) cost = 0; // recast: snap back
  const radianceBeforeCast = p.radiance;
  if (!spendResource(sim, p, cost)) return false;
  const over = applyNatalieOverload(sim, p, radianceBeforeCast);
  p.state = 'ability'; p.t = 0; sim.emit({ t: 'ability', name: ab.name, hero: p.hero }); p.idleT = 0;
  const f = forwardOf(t.yaw);
  sim.emit({ t: 'spellFx', id: p.hero + ':ability' + (which + 1), x: t.x, y: t.y + 1.2, z: t.z });
  switch (p.hero + which) {
    case 'christian0': p.devour = 3; break;
    case 'christian1':
      if (!p.anchor) { p.anchor = { x: t.x, z: t.z, t: 20 }; sim.hazards.push({ spell: 'christian:ability2', ownerHero: p.hero, ownerCompanion: -1, kind: 'anchor', x: t.x, z: t.z, r: 0.8, life: 20, maxLife: 20, dps: 0, team: 0 }); }
      else { const ax = p.anchor.x, az = p.anchor.z; const steps = 8; for (let i = 0; i <= steps; i++) { const k = i / steps; sim.hazards.push({ spell: 'christian:ability2', ownerHero: p.hero, ownerCompanion: -1, kind: 'fire', x: t.x + (ax - t.x) * k, z: t.z + (az - t.z) * k, r: 1.4, life: 4, maxLife: 4, dps: 14 * magicLevelMultiplier(sim.opts.heroLevel), team: 0 }); }
        t.x = ax; t.z = az; p.anchor = null; p.iframes = 0.3; sim.hazards = sim.hazards.filter(h2 => h2.kind !== 'anchor'); sim.emit({ t: 'explosion', x: ax, z: az, r: 2, color: [1, 0.6, 0.2] }); }
      break;
    case 'wayward0': p.jest = 4; for (const e of sim.enemiesNear(t.x, t.z, 10)) { const en = sim.world.get(e, 'enemy')!; en.lostTarget = 0; } sim.emit({ t: 'bark', trigger: 'jest', speaker: 'wayward' }); break;
    case 'wayward1': {
      a.hp = Math.max(1, a.hp - a.maxHp * 0.05);
      for (const e of sim.enemiesNear(t.x, t.z, 5)) { const et = sim.world.get(e, 'tf')!; if (Math.abs(wrapAngle(Math.atan2(et.x - t.x, et.z - t.z) - t.yaw)) > 0.8) continue; const en = sim.world.get(e, 'enemy')!; en.guardBroken = 5;
        sim.damageEnemy(e, meleeProfile(p).dmg * 2.2 * damageMultiplier(sim, p), { source: 'magic', heavy: true, knock: 1.5, fromX: t.x, fromZ: t.z, ignoreBlock: true, stun: 1.0, kind: 'spell' }); }
      for (const pe of sim.world.query('proj')) { const pr = sim.world.get(pe, 'proj')!; const pt = sim.world.get(pe, 'tf')!; if (pr.team === 1 && dist2(pt.x, pt.z, t.x, t.z) < 36) sim.world.destroy(pe); }
      sim.emit({ t: 'cast', kind: 'break', x: t.x + f[0] * 2, y: 1.2, z: t.z + f[1] * 2 }); sim.hitstop = 0.08; break;
    }
    default: recruitAbility(sim, p, which as 0 | 1); break;
    case 'edmund0': { let best = -1, bd = 64; sim.arena.thresholds.forEach((th, ti) => { const d2 = (th.inner[0] - t.x) ** 2 + (th.inner[1] - t.z) ** 2; if (th.segments < th.maxSegments && d2 < bd) { bd = d2; best = ti; } });
      if (best >= 0) { const th = sim.arena.thresholds[best]; const n = Math.min(3, th.maxSegments - th.segments); sim.setBarricade(best, th.segments + n); sim.stats.repairs += n; sim.emit({ t: 'barricade', ti: best, segments: th.segments, repaired: true }); sim.emit({ t: 'message', text: `Field Repair: +${n} segments` }); }
      else { a.hp = Math.min(a.maxHp, a.hp + a.maxHp * 0.15); sim.emit({ t: 'message', text: 'Field Repair: patched himself up (+15% HP)' }); }
      sim.emit({ t: 'cast', kind: 'repair', x: t.x, y: 1, z: t.z }); break; }
    case 'edmund1':
      for (const e of sim.enemiesNear(t.x, t.z, 4)) sim.damageEnemy(e, meleeProfile(p).dmg * 1.8 * damageMultiplier(sim, p), { source: 'melee', heavy: true, knock: 3, fromX: t.x, fromZ: t.z, knockdown: true, kind: 'ability' });
      sim.emit({ t: 'explosion', x: t.x, z: t.z, r: 4, color: [0.9, 0.7, 0.4] }); sim.hitstop = 0.1; break;
    case 'natalie0': p.circle = circleSecs(sim); p.mercyShield = Math.max(p.mercyShield, NAT_TUNE.ward); // v0.9 Radiance Ward
      sim.hazards.push({ spell: 'natalie:ability1', ownerHero: p.hero, ownerCompanion: -1, kind: 'circle', x: t.x, z: t.z, r: 6, life: p.circle, maxLife: p.circle, dps: 0, team: 0 }); break; // reveal of bindings inside handled in sim.stepHazards
    case 'natalie1': fireInTheHand(sim, p, over); break;
  }
  return true;
}

export function fireInTheHand(sim: Sim, p: Player, over: number) {
  const t = sim.playerTf, a = sim.playerActor, f = forwardOf(t.yaw);
  // self-burn (§26.17): 4% HP when cast within 3m of hide/wing enemies
  if (sim.enemiesNear(t.x, t.z, 3).some(e => sim.world.get(e, 'enemy')!.def.hide)) { a.hp = Math.max(1, a.hp - a.maxHp * 0.04); p.hurtFlash = 0.3; sim.emit({ t: 'message', text: 'The fire runs down into her hand', kind: 'warn' }); }
  for (const e of sim.enemiesNear(t.x, t.z, 6.5)) { const et = sim.world.get(e, 'tf')!; if (Math.abs(wrapAngle(Math.atan2(et.x - t.x, et.z - t.z) - t.yaw)) > 0.65) continue;
    sim.applyBurn(e, 4, 10 * over * damageMultiplier(sim, p) * magicLevelMultiplier(sim.opts.heroLevel), sim.rewardOwner(p.hero)); sim.damageEnemy(e, 14 * over * damageMultiplier(sim, p), { source: 'magic', knock: 0.6, fromX: t.x, fromZ: t.z, kind: 'natalie_hand' }); }
  sim.emit({ t: 'cast', kind: 'fire', x: t.x + f[0] * 3, y: 1.1, z: t.z + f[1] * 3 });
}

// ---------------------------------------------------------------- defense (§4.4)
export function playerTakeHit(sim: Sim, from: Entity | null, dmg: number, o: { guardBreak?: boolean; unblockable?: boolean; projectile?: boolean; magic?: boolean; fromX: number; fromZ: number; knock?: number; fire?: boolean }): 'hit' | 'blocked' | 'parried' | 'perfect' | 'dodged' | 'absorbed' {
  const p = sim.player; const t = sim.playerTf; const a = sim.playerActor;
  const perkKey = sim.hordeFieldPerks ? sim.valorPool(sim.ownerForPlayer(p)) : '';
  if (p.state === 'down' || p.state === 'dead') return 'dodged';
  if (p.iframes > 0 || p.state === 'finisher') {
    if (p.state === 'dodge' && p.perfectDodgeCd <= 0) { p.perfectDodgeCd = 8; p.slowmo = 0.5; sim.timeScale = 0.5; sim.emit({ t: 'dodge', perfect: true }); sim.addMeter(15); halfMoon(sim); onPerfectDodge(sim); }
    if (p.jest > 0) sim.addValor(10, t.x, t.z, 'jest');
    return 'dodged';
  }
  if (o.magic && p.hero === 'christian' && (p.devour > 0 || p.ultT > 0)) { p.flame = Math.min(4, p.flame + 1); gainResource(p, 5); sim.emit({ t: 'parry', perfect: false, x: t.x, z: t.z }); return 'absorbed'; }
  const toAtt = Math.atan2(o.fromX - t.x, o.fromZ - t.z); const frontal = Math.abs(wrapAngle(toAtt - t.yaw)) < Math.PI / 3;
  const canDefend = !o.unblockable && frontal && (p.state === 'free' || p.state === 'attack' || p.state === 'ability' || p.state === 'charge');
  const parryBonus = (p.meleeSlot >= 0 && p.spoils[p.meleeSlot]?.def.id === 'warden_sword' ? 0.05 : 0)
    + (sim.hordeFieldPerks?.bonus(perkKey, 'parry') ?? 0);
  const knockback = 1 - (sim.hordeFieldPerks?.bonus(perkKey, 'anchor') ?? 0);
  if (canDefend && p.parryT <= parryWindowSeconds(sim.opts.persistentBonus, true, parryBonus)) {
    p.parryT = 99; sim.emit({ t: 'parry', perfect: true, x: t.x, z: t.z }); sim.hitstop = Math.max(sim.hitstop, 0.12);
    sim.onHordeCombat?.(sim.rewardOwner(p.hero), { perfectParries: 1 });
    gainResource(p, 15); sim.addMeter(25); sim.stats.perfectParries++; sim.roundPerfectParries++; p.idleT = 0;
    const lesson = sim.hordeLessons?.perfectParry(sim.valorPool(sim.ownerForPlayer(p)), sim.time, from !== null);
    if (lesson) for (const id of lesson.cues) sim.noteHordeLesson(id);
    if (from !== null) { const en = sim.world.get(from, 'enemy'); if (en && en.state !== 'dead') { en.state = 'stagger'; en.t = 1.2; en.ripostable = 1.4 + (lesson?.riposte ?? 0); sim.releaseTokens(from); } }
    if (from !== null) sim.awardCombatValor(from, 'parry');
    if (p.hero === 'christian' && from !== null) p.flame = Math.min(4, p.flame + 1);
    onPerfectParry(sim, from);
    if (p.jest > 0) sim.addValor(10, t.x, t.z, 'jest');
    t.yaw = toAtt; return 'perfect';
  }
  if (canDefend && p.parryT <= parryWindowSeconds(sim.opts.persistentBonus, false, parryBonus)) {
    p.parryT = 99; sim.emit({ t: 'parry', perfect: false, x: t.x, z: t.z });
    if (from !== null) { const en = sim.world.get(from, 'enemy'); if (en && en.state !== 'dead') { en.state = 'stagger'; en.t = 0.4; sim.releaseTokens(from); } }
    if (p.jest > 0) sim.addValor(10, t.x, t.z, 'jest');
    return 'parried';
  }
  if (canDefend && p.blockHeld && p.state === 'free') {
    const cost = o.guardBreak ? 999 : clamp(dmg * 1.2, 5, 25); p.stamina -= cost; p.staminaDelay = 0.6; // Hook-Blade: the hook breaks guard
    if (p.stamina > 0) { sim.emit({ t: 'block', x: t.x, z: t.z, broke: false }); a.knockX += Math.sin(toAtt + Math.PI) * 1.5 * knockback; a.knockZ += Math.cos(toAtt + Math.PI) * 1.5 * knockback; return 'blocked'; }
    p.stamina = 0; p.winded = 1.5; dmg *= 0.5; sim.emit({ t: 'block', x: t.x, z: t.z, broke: true });
  }
  // take the hit
  if (sim.opts.godMode) dmg = 0;
  if (!o.fire && (from !== null || o.projectile)) dmg *= 1 - (sim.hordeFieldPerks?.bonus(perkKey, 'protection') ?? 0);
  dmg = absorbHeroSpellWard(sim, p, dmg);
  if (p.mercyShield > 0) { const ab = Math.min(p.mercyShield, dmg); p.mercyShield -= ab; dmg -= ab; }
  dmg = recruitDefense(p, dmg);
  if (p.hero === 'edmund') dmg *= (1 - 0.01 * Math.min(15, p.names)) * (p.ultT > 0 ? 0.5 : 1); // Repair & Repent · The List of Names
  const lessonKey = sim.hordeLessons ? sim.valorPool(sim.ownerForPlayer(p)) : '';
  dmg = sim.hordeLessons?.absorb(lessonKey, sim.time, dmg) ?? dmg;
  if (o.fire && dmg <= 0) return 'absorbed';
  dmg = Math.min(a.hp, dmg);
  a.hp -= dmg; a.flash = 0.1; p.hurtFlash = 0.3; sim.stats.damageTaken += dmg; p.dmgTakenRecently += dmg;
  if (dmg > 0) { p.lastHurtT = sim.time; cancelHealingCast(p); resetExecutionStreak(p); }
  if (!o.fire || sim.time - (p.lastFireCue ?? -Infinity) >= 0.5 || a.hp <= 0) {
    if (o.fire) p.lastFireCue = sim.time;
    sim.emit({ t: 'hurt', dmg, fromX: o.fromX, fromZ: o.fromZ, src: from !== null ? sim.world.get(from, 'enemy')?.def.id ?? 'other' : o.projectile ? 'projectile' : 'hazard' });
    sim.combo = 0; sim.comboT = 0; sim.addMeter(-p.meter * 0.25);
  }
  if (p.hero === 'christian' && dmg > 0) { p.flame = Math.max(0, p.flame - 1); p.flameHits = 0; }
  if (p.hero === 'wayward') p.grief = Math.min(100, p.grief + dmg * 1.1);
  p.killsNoHit = 0;
  if (o.knock) {
    const knock = o.knock * knockback * (sim.hordeLessons?.knockback(lessonKey, sim.time) ?? 1);
    a.knockX += Math.sin(toAtt + Math.PI) * knock * 4; a.knockZ += Math.cos(toAtt + Math.PI) * knock * 4;
  }
  if (dmg >= 10 && (p.state === 'free' || p.state === 'charge')) { p.state = 'hit'; p.t = 0; }
  if (!o.fire) p.iframes = Math.max(p.iframes, 0.22); // crowd-hit protection must not slow continuous ground damage
  if (a.hp <= 0) {
    a.hp = 0;
    // Christian, The Witness branch: once-per-run last-stand lunge (not a revive), §26.15
    if (p.hero === 'christian' && !p.lastStandUsed && sim.opts.skills.includes('christian_last_stand')) { p.lastStandUsed = true; lastStandLunge(sim, p); }
    if (p.lamps.includes('waking')) { p.lamps = []; p.state = 'down'; p.downT = 3; sim.emit({ t: 'playerDown' }); for (const e of sim.enemiesNear(t.x, t.z, 6)) { const et = sim.world.get(e, 'tf')!; const ea = sim.world.get(e, 'actor')!; ea.knockX += (et.x - t.x) * 3; ea.knockZ += (et.z - t.z) * 3; } }
    else { p.state = 'dead'; p.lamps = []; sim.emit({ t: 'playerDown' }); sim.finish('dead'); }
  }
  return 'hit';
}
function lastStandLunge(sim: Sim, p: Player) {
  const t = sim.playerTf; const f = forwardOf(t.yaw); const dmg = meleeProfile(p).dmg * 6 * damageMultiplier(sim, p);
  for (let i = 1; i <= 8; i++) for (const e of sim.enemiesNear(t.x + f[0] * i, t.z + f[1] * i, 1.4)) sim.damageEnemy(e, dmg, { source: 'melee', heavy: true, crit: true, knock: 2, fromX: t.x, fromZ: t.z, kind: 'finisher' });
  sim.emit({ t: 'message', text: 'Surrender to God, not to the demon', kind: 'big' }); sim.emit({ t: 'explosion', x: t.x + f[0] * 4, z: t.z + f[1] * 4, r: 3, color: [1, 0.6, 0.2] }); sim.hitstop = 0.2;
}
export { LAMPS };
