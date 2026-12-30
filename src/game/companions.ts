// §7 AI companions (v0.9). Up to two unlocked heroes fight beside the player with a simplified kit: their light string,
// a heavy every third swing and one ability, never an ultimate. Level = their own Hero Mastery, and they wear their own gear
// (hp/damage multipliers resolved by the hub). Commands come from the companion radial (C hold / D-pad → hold):
// Follow · Hold Position · Focus Target · Defend Barricade · Regroup. At 0 HP a companion is downed for 30 s; hold Interact
// beside them for 3 s to revive. A bleed-out returns next round at 50% HP.
// AI priority (§7): self-preserve (dodge red telegraphs) → obey the command → protect the player → priority targets
// (cultist casters, Orc archers, couriers) → nearest enemy.
// Duo Strikes (Rank 12): you and a companion hit the same staggered target within 1 s → a pair-specific strike.
import type { Entity } from '../engine/ecs';
import { clamp, dist2, turnToward, wrapAngle } from '../engine/math';
import { HEROES, type HeroId, type AttackDef } from './data/heroes';
import { SIGNATURE_DMG } from './data/weapons';
import type { Sim } from './sim';
import { emptyCommand, newPerfectState, type PerfectState, type Actor, type Transform, type PlayerCommand, type Player } from './types';
import { combatLoadoutFor, combatMoveForAttack, defaultCombatLoadout, type HeroCombatLoadout } from './meta/combat-loadout';
import { simOptionsFor } from './meta/loadout';
import type { Profile } from './meta/save';
import { applyNatalieOverload, clearPlayerCombatInput, findFinisherTarget, fireInTheHand, gainResource, liveAttackTiming, makePlayerState, spendResource, meleeProfile, modeSwitching, moveWorld, performFinisher, softTarget } from './player';
import { COMBAT_BUFFER_SECONDS, meleeDefenseReady, meleeImpactSeconds } from './combat-timing';
import { parryWindowSeconds, resolveCombatStats, snapshotCombatDamage, staminaRecoveryRate } from './combat-stats';
import { onFinisher, onPerfectParry } from './talents';
import { activeWindow, cancelSpellCharge, currentSpread, stepRanged } from './guns';
import { absorbHeroSpellWard } from './spell-wards';
import { advanceHealingCast, cancelHealingCast, sanitizeHealingXp } from './healing';
import { advanceExecution, beginExecution, cancelExecution, observeExecutionHealth, resetExecutionStreak } from './execution';
import { NO_MODS } from './meta/mods';

export type CompanionOrder = 'follow' | 'hold' | 'focus' | 'barricade' | 'regroup' | 'explore' | 'doors';
export const COMPANION_ORDERS: { id: CompanionOrder; label: string }[] = [
  { id: 'follow', label: 'Follow' }, { id: 'hold', label: 'Hold Position' }, { id: 'focus', label: 'Focus Target' },
  { id: 'barricade', label: 'Defend Barricade' }, { id: 'regroup', label: 'Regroup' },
  { id: 'explore', label: 'Explore' }, { id: 'doors', label: 'Toggle Door Buying' },
];
/** what the hub hands the sim for each companion */
export interface CompanionSpec { hero: HeroId; level: number; arcana?: number; hpMul?: number; dmgMul?: number; human?: boolean }
export interface Companion extends PerfectState {
  e: Entity; hero: HeroId; slot: number; level: number; dmgMul: number; human: boolean;
  arcana?: number;
  /** Captured in reward sources; retained when a disconnected human returns to AI. */
  rewardProfile?: string;
  /** Human P2 choices come only from its joined profile, never from sim.opts/P1. */
  combatLoadout?: HeroCombatLoadout;
  combatOptions?: ReturnType<typeof simOptionsFor>;
  combatStamina?: number; combatStaminaDelay?: number; combatSequence?: string; combatWindow?: number;
  nativeCaster?: Player; nativeAltCd?: number;
  charcoalHits?: number; charcoalT?: number;
  state: 'active' | 'downed' | 'out'; downT: number;
  /** Authored story viewpoints retain the joined profile without a physical actor. */
  spectator?: boolean;
  order: CompanionOrder; holdX: number; holdZ: number; barricade: number; focusE: Entity;
  independentDoors?: boolean;
  hordeTraining?: number;
  /** swing timing */ swingT: number; chain: number; target: Entity;
  abilityCd: number; magicCd: number; ultCd: number; dodgeT: number; dodgeX: number; dodgeZ: number; tauntT: number; stealthT: number; nextHitMul: number; /** The Half-Moon Palm-Cut: shared invulnerability */ invulnT: number;
  anim: string; lastHurtT: number; lastFireCue?: number; repairT?: number;
  /** A visible wind-up must finish before an AI/P2 melee strike deals damage. */
  swingMotion?: { duration: number; startup: number; active: number; recovery: number; clip: string; atk: AttackDef; target: Entity; damage: number; hit: boolean; hitTargets: Set<Entity>; authoredCombo?: boolean };
  bufferedAttack?: { heavy: boolean; time: number };
  bufferedDodge?: number;
}
export const DOWN_TIME = 30, REVIVE_TIME = 3, ABILITY_CD = 14, DUO_WINDOW = 1, DUO_CD = 20;
/** XP/Silver: −10% per companion; solo (once a slot is open) earns the Lone Vigil +25% (§7 [TUNING]) */
export const rewardMul = (companions: number, slotsOpen: number) => (companions > 0 ? 1 - 0.1 * companions : slotsOpen > 0 ? 1.25 : 1);
/** +10% enemies per companion */
export const enemyCountMul = (companions: number) => 1 + 0.1 * companions;
/** Warden Rank 2 opens slot 1, Rank 12 slot 2 (and Duo Strikes) */
export const companionSlots = (rank: number) => (rank >= 12 ? 2 : rank >= 2 ? 1 : 0);
const PRIORITY = new Set(['cultist_invoker', 'orc_archer', 'borrowed_courier', 'bead_thrower']);
/** the one ability each companion brings (§7: "one ability") */
export const COMPANION_ABILITY: Record<HeroId, string> = {
  christian: 'Anchor the Path', wayward: 'A Jest for the Occasion', natalie: 'Lothen Circle', edmund: 'Field Repair', bard: 'The Hidden Plate',
  aseel: 'The Wardens Hold', kayfa: 'Relay Ward', stone: 'Lamp of Absences', amara: 'Count the Exits', walter: 'Fold the Threshold',
};
/** pair-specific Duo Strikes (§7), keyed by the sorted pair */
export const DUO_STRIKES: Record<string, string> = {
  'christian+natalie': 'Raise Their Lights', 'bard+wayward': 'Stand by My Chronology', 'aseel+kayfa': 'The Eastern Lamp', 'aseel+natalie': 'Strike the Bindings',
};
export const duoKey = (a: HeroId, b: HeroId) => [a, b].sort().join('+');

export function spawnCompanions(sim: Sim, specs: CompanionSpec[], slotStart = sim.companions.length) {
  const pt = sim.playerTf;
  specs.slice(0, 2).forEach((s, i) => {
    const slot = slotStart + i; const h = HEROES[s.hero]; const e = sim.world.create(); const x = pt.x + (slot ? 1.4 : -1.4), z = pt.z - 1.2;
    const hp = Math.round(h.hp * (1 + 0.02 * (s.level - 1)) * (s.hpMul ?? 1));
    const ground = sim.arena.campaignCell ? sim.arena.terrainHeight?.(x, z) ?? 0 : 0;
    sim.world.add(e, 'tf', { x, y: ground, z, px: x, py: ground, pz: z, yaw: pt.yaw, vx: 0, vy: 0, vz: 0 });
    sim.world.add(e, 'actor', { team: 0, hp, maxHp: hp, radius: 0.42, height: 1.8, flash: 0, hitstop: 0, knockX: 0, knockZ: 0, dead: false, deadT: 0, burn: 0, burnDps: 0, chill: 0, bound: 0, stun: 0, reveal: 0 });
    sim.companions.push(sim.bindPerfectState<Companion>({ ...newPerfectState(), e, hero: s.hero, slot, level: s.level, arcana: s.arcana, dmgMul: (1 + 0.03 * (s.level - 1)) * (s.dmgMul ?? 1), human: !!s.human, state: 'active', downT: 0, order: 'follow', holdX: x, holdZ: z, barricade: -1, focusE: -1,
      swingT: 0, chain: 0, target: -1, abilityCd: 4 + i * 3, magicCd: 0, ultCd: 0, dodgeT: 0, dodgeX: 0, dodgeZ: 0, tauntT: 0, stealthT: 0, nextHitMul: 1, invulnT: 0, anim: 'idle', lastHurtT: -9 }, slot));
  });
}
export function removeCompanion(sim: Sim, slot: number) {
  const i = sim.companions.findIndex(c => c.slot === slot); if (i < 0) return;
  sim.world.destroy(sim.companions[i].e); sim.companions.splice(i, 1);
}
/** P2 occupies an AI slot, never an additional party member. Remember the slot
 * across disconnects so a reconnect takes over the same AI fallback. */
export function joinCoopCompanion(sim: Sim, spec: CompanionSpec, preferredSlot?: number, profileId?: string): Companion | null {
  if (sim.companions.some(c => c.human)) return null;
  const replaced = sim.companions.find(c => c.slot === preferredSlot) ?? sim.companions[0];
  const index = replaced ? sim.companions.indexOf(replaced) : 0;
  const slot = replaced?.slot ?? 0;
  const oldTf = replaced && { ...compTf(sim, replaced) };
  const oldActor = replaced && { ...compActor(sim, replaced) };
  if (replaced) { removeCompanion(sim, slot); sim.world.flush(); }
  spawnCompanions(sim, [{ ...spec, human: true }], slot);
  const companion = sim.companions.pop()!;
  // Slot-indexed targeting and Duo Strikes must keep the original party order.
  sim.companions.splice(index, 0, companion);
  if (replaced && oldTf && oldActor) {
    Object.assign(compTf(sim, companion), oldTf);
    sim.inheritActorResidence(companion.e, replaced.e);
    companion.hordeTraining = replaced.hordeTraining;
    const actor = compActor(sim, companion), maxHp = actor.maxHp;
    Object.assign(actor, oldActor, { maxHp, hp: replaced.state === 'active'
      ? Math.min(maxHp, Math.max(0, maxHp * oldActor.hp / oldActor.maxHp)) : 0 });
    // Rejoining/switching characters cannot heal, revive or refresh abilities.
    companion.state = replaced.state; companion.downT = replaced.downT;
    companion.abilityCd = replaced.abilityCd; companion.magicCd = replaced.magicCd;
    companion.ultCd = replaced.ultCd; companion.invulnT = replaced.invulnT;
    companion.combatStamina = replaced.combatStamina; companion.combatStaminaDelay = replaced.combatStaminaDelay;
    if (replaced.hero === companion.hero && replaced.nativeCaster && (profileId === undefined || replaced.rewardProfile === profileId)) {
      companion.nativeCaster = replaced.nativeCaster;
      companion.nativeCaster.e = companion.e;
      companion.nativeAltCd = replaced.nativeAltCd;
      cancelSpellCharge(companion.nativeCaster);
      cancelHealingCast(companion.nativeCaster);
      cancelExecution(companion.nativeCaster);
    }
    companion.anim = replaced.state === 'active' ? 'idle' : 'death';
  }
  if (sim.duoMark?.by === slot) sim.duoMark = null;
  return companion;
}
export const compTf = (sim: Sim, c: Companion) => sim.world.get(c.e, 'tf')!;
export const compActor = (sim: Sim, c: Companion) => sim.world.get(c.e, 'actor')!;

export function clearGuestCombatInput(c: Companion) {
  delete c.bufferedAttack; delete c.bufferedDodge;
  if (c.nativeCaster) clearPlayerCombatInput(c.nativeCaster);
}
/** Call on P2 join and after its menu saves. Never refills health, stamina or cooldowns. */
export function applyCompanionLoadout(sim: Sim, companion: Companion, profile: Profile): boolean {
  if (!companion.human || !profile.heroes[companion.hero]) return false;
  const options = simOptionsFor(profile, companion.hero), actor = compActor(sim, companion);
  const ratio = actor.maxHp > 0 ? actor.hp / actor.maxHp : 1;
  companion.rewardProfile = profile.profileId;
  companion.level = options.heroLevel; companion.combatOptions = options;
  companion.combatLoadout = combatLoadoutFor(profile, companion.hero);
  const stats = resolveCombatStats(companion.hero, options, sim.opts.startRound <= 1 ? 1.25 : 1);
  // If the pad disconnects, the replacement AI keeps its established Mastery scaling.
  companion.dmgMul = (1 + 0.03 * (companion.level - 1)) * stats.damageMul;
  actor.maxHp = stats.maxHp;
  actor.hp = Math.min(actor.maxHp, Math.max(0, actor.maxHp * ratio));
  companion.combatStamina ??= 100; companion.combatStaminaDelay ??= 0;
  // Shares P2's body, but none of P1's resources or perfect-state bindings.
  const caster = companion.nativeCaster ?? makePlayerState(companionSpellSim(sim, companion), companion.hero, companion.e);
  caster.focusMax = stats.focusMax;
  caster.radianceMax = stats.radianceMax;
  caster.focus = Math.min(caster.focus, caster.focusMax); caster.radiance = Math.min(caster.radiance, caster.radianceMax);
  caster.speedMul = stats.moveSpeedMul;
  caster.resGain = stats.persistentBonus.resGain;
  caster.healingXp = sanitizeHealingXp(options.healingXp);
  companion.nativeCaster = caster;
  return true;
}

function companionDamageScale(sim: Sim, c: Companion) {
  if (c.human && c.combatOptions) return 1; // Human hits receive the target-specific profile multiplier in Sim.
  return c.dmgMul * (1 + 0.08 * Math.max(0, sim.round - 1));
}

/** Scoped native spell view. World/RNG are shared; options, resources and reward identity belong to P2. */
function companionSpellSim(sim: Sim, c: Companion, damageKind: 'magic' | 'gun' = 'magic'): Sim {
  const view = Object.create(sim) as Sim;
  view.opts = { ...sim.opts, skills: [], healingXp: 0, heroAttributes: { hp: 0, magic: 0, damage: 0, speed: 0 }, persistentBonus: NO_MODS(),
    ...c.combatOptions, hero: c.hero, heroLevel: c.level,
    combatLoadout: c.combatLoadout ?? defaultCombatLoadout(c.hero) };
  if (c.nativeCaster) view.player = c.nativeCaster;
  view.emit = event => {
    if (event.t === 'shot' || event.t === 'recoil' || event.t === 'denied') sim.emit({ ...event, companionSlot: c.slot });
    else sim.emit(event);
  };
  view.silenced = () => false; // P1's binder tether is not P2's silence state; P2 bound/stun gates its controller.
  view.rewardOwner = () => sim.rewardOwner(c.hero, c.slot, c.rewardProfile ?? null);
  view.ownerForPlayer = p => sim.ownerForPlayer(p);
  view.damageEnemy = (entity, damage, hit) => sim.damageEnemy(entity, damage, { ...hit, hero: c.hero, companion: c.slot, profileId: c.rewardProfile ?? null });
  view.applyBurn = (entity, duration, dps, _owner, source = damageKind) => sim.applyBurn(entity, duration, dps, sim.rewardOwner(c.hero, c.slot, c.rewardProfile ?? null), source);
  view.setBarricade = (index, segments) => sim.setBarricade(index, segments);
  return view;
}
/** Viewport feedback uses the same handling as the guest's actual shot. */
export function companionGunHud(sim: Sim, c: Companion, cmd: PlayerCommand) {
  const caster = c.nativeCaster;
  const gun = caster?.lastRanged === 'gun' ? caster.spoils[caster.gunSlot]?.gun : undefined;
  if (!caster || !gun || sim.arena.campaignCell || c.spectator || c.state !== 'active') return;
  const view = companionSpellSim(sim, c, 'gun');
  return { gun, spread: currentSpread(view, caster, gun, cmd), window: activeWindow(view, caster, gun) };
}

/** can enemies target / hit this companion */
export const targetable = (sim: Sim, c: Companion) => sim.inLocalPlay(c.e) && !c.spectator && c.state === 'active' && c.stealthT <= 0 && compActor(sim, c).hp > 0;

// ---------------------------------------------------------------- orders
export function orderCompanions(sim: Sim, order: string) {
  const o = COMPANION_ORDERS.find(x => x.id === order); if (!o || !sim.companions.length) return;
  const pt = sim.playerTf; const p = sim.player;
  const focus = aliveEnemy(sim, p.pingE) ? p.pingE : aliveEnemy(sim, p.lockTarget) ? p.lockTarget : enemyAhead(sim);
  let bar = -1; if (o.id === 'barricade') { let bd = Infinity; sim.arena.thresholds.forEach((th, i) => { const d = dist2(pt.x, pt.z, th.inner[0], th.inner[1]); if (d < bd && sim.zoneOpen(sim.arena.grid.zoneAt(th.inner[0], th.inner[1]))) { bd = d; bar = i; } }); }
  const recipients = sim.companions.filter(c => !c.human && !c.spectator);
  if (!recipients.length) return;
  for (const c of recipients) {
    if (o.id === 'doors') { c.independentDoors = c.independentDoors === false; continue; }
    c.order = o.id; c.holdX = pt.x; c.holdZ = pt.z; c.focusE = focus; c.barricade = bar;
    if (o.id === 'focus' && focus >= 0) c.target = focus;
  }
  sim.emit({ t: 'message', text: o.id === 'focus' && focus < 0 ? 'Focus Target: nothing marked (ping an enemy first)' : `Companions: ${o.label}`, kind: 'info' });
  if (o.id !== 'explore' && o.id !== 'doors') sim.emit({ t: 'bark', trigger: 'companion_' + o.id, speaker: recipients[0].hero });
}
const aliveEnemy = (sim: Sim, e: Entity) => e >= 0 && sim.inLocalPlay(e) && !!sim.world.get(e, 'enemy') && !sim.world.get(e, 'actor')!.dead;
function enemyAhead(sim: Sim): Entity {
  const pt = sim.playerTf; let best: Entity = -1, bs = Infinity;
  for (const e of sim.enemiesNear(pt.x, pt.z, 16)) { const t = sim.world.get(e, 'tf')!; const ang = Math.abs(wrapAngle(Math.atan2(t.x - pt.x, t.z - pt.z) - sim.cmd.camYaw)); if (ang > 0.5) continue; const s = Math.hypot(t.x - pt.x, t.z - pt.z) * (1 + ang); if (s < bs) { bs = s; best = e; } }
  return best;
}

// ---------------------------------------------------------------- step
export function stepCompanions(sim: Sim, dt: number, cmd: PlayerCommand, humanCmd?: PlayerCommand) {
  if (sim.primaryInPlay && cmd.companionOrder) orderCompanions(sim, cmd.companionOrder);
  if (sim.primaryInPlay && sim.duoCd > 0) sim.duoCd -= dt;
  // Native P1 recruitTick only maintains Relay Ward when P1 is Kayfa. A P2
  // ward must retain its own slow/reveal even after its caster leaves the slot.
  for (const h of sim.hazards) if (h.spell === 'kayfa:alternate' && h.ownerHero === 'kayfa' && (h.ownerCompanion ?? -1) >= 0 && h.life > 0) {
    for (const e of sim.enemiesNear(h.x, h.z, h.r)) {
      const actor = sim.world.get(e, 'actor')!;
      actor.reveal = Math.max(actor.reveal, 0.5); actor.chill = Math.max(actor.chill, 0.5);
    }
  }
  for (const c of sim.companions) {
    if (!sim.inLocalPlay(c.e)) continue;
    const t = compTf(sim, c), a = compActor(sim, c);
    if (c.spectator) { t.vx = t.vz = 0; delete c.swingMotion; clearGuestCombatInput(c); c.swingT = 0; c.anim = 'idle'; continue; }
    const frozen = c.human && c.state === 'active' && sim.impactPauseEnabled && a.hitstop > 0;
    if (frozen) {
      a.hitstop = Math.max(0, a.hitstop - dt);
      bufferHumanMelee(c, humanCmd ?? emptyCommand(), dt);
      t.vx = t.vz = 0;
      continue;
    }
    if (!sim.impactPauseEnabled || c.state !== 'active') a.hitstop = 0;
    c.idleT += dt;
    if (c.idleT > 5 && sim.phase === 'combat') sim.addMeter(-c.meter * 0.05 * dt, c.hero, c.slot);
    if (c.charcoalT !== undefined) c.charcoalT = Math.max(0, c.charcoalT - dt);
    c.abilityCd -= dt; c.magicCd -= dt; c.ultCd -= dt; c.dodgeT -= dt; c.invulnT -= dt; c.tauntT -= dt; c.stealthT -= dt; c.swingT -= dt; a.flash = Math.max(0, a.flash - dt);
    if (c.human && c.combatLoadout) {
      c.nativeAltCd = Math.max(0, (c.nativeAltCd ?? 0) - dt);
      c.combatWindow = Math.max(0, (c.combatWindow ?? 0) - dt);
      c.combatStaminaDelay = Math.max(0, (c.combatStaminaDelay ?? 0) - dt);
      if (!c.combatStaminaDelay && !humanCmd?.blockHeld && (!humanCmd?.sprint || Math.hypot(humanCmd.moveX, humanCmd.moveY) <= 0.1)) {
        const perk = sim.hordeFieldPerks?.bonus(sim.valorPool(sim.rewardOwner(c.hero, c.slot, c.rewardProfile ?? null)), 'stamina') ?? 0;
        const regen = staminaRecoveryRate(c.combatOptions?.persistentBonus) * (1 + perk);
        c.combatStamina = Math.min(100, (c.combatStamina ?? 100) + regen * dt);
      }
      if (c.nativeCaster) {
        const caster = c.nativeCaster;
        caster.fireCd = Math.max(0, caster.fireCd - dt);
        caster.altCd = c.nativeAltCd;
        caster.focus = Math.min(caster.focusMax, caster.focus + 2 * caster.resGain * dt);
        caster.radiance = Math.min(caster.radianceMax, caster.radiance + 4 * caster.resGain * dt);
        caster.overloadFlash = Math.max(0, caster.overloadFlash - dt);
        caster.numbT = Math.max(0, caster.numbT - dt);
        caster.mercyShield = Math.max(0, caster.mercyShield - dt * 2);
      }
    }
    if (c.state !== 'active' && c.nativeCaster) { cancelSpellCharge(c.nativeCaster); resetExecutionStreak(c.nativeCaster); }
    if (c.state === 'out') { a.dead = true; continue; }
    if (c.state === 'downed') {
      clearGuestCombatInput(c);
      stepCompanionBleedout(sim, c, dt);
      continue;
    }
    advanceSwing(sim, c, t, a);
    if (c.human) { stepHumanCompanion(sim, dt, c, humanCmd ?? emptyCommand()); continue; }
    if (a.stun > 0 || a.bound > 0) { a.stun -= dt; a.bound -= dt; c.anim = 'hit'; integrateC(sim, a, t, 0, 0, dt); continue; }
    const pt = sim.navigationTarget(); const speed = HEROES[c.hero].speed * 1.05; let mvx = 0, mvz = 0;
    // 1. self-preserve: roll away from a red telegraph aimed at us
    if (c.dodgeT > 0) { mvx = c.dodgeX * speed * 2.2; mvz = c.dodgeZ * speed * 2.2; c.anim = 'dodge'; integrateC(sim, a, t, mvx, mvz, dt); continue; }
    for (const e of sim.enemiesNear(t.x, t.z, 4)) { const en = sim.world.get(e, 'enemy')!; if (en.state !== 'windup' || en.telegraphKind !== 'red' || en.tgt !== c.slot) continue;
      const et = sim.world.get(e, 'tf')!; const l = Math.hypot(t.x - et.x, t.z - et.z) || 1; c.dodgeX = -(t.z - et.z) / l; c.dodgeZ = (t.x - et.x) / l; c.dodgeT = 0.35; a.hitstop = 0; break; }
    if (c.dodgeT > 0) continue;
    // 2. obey the command: where to stand, and how far from there to fight
    let ax = pt.x, az = pt.z, leash = 4, engage = 7;
    if (c.order === 'hold') { ax = c.holdX; az = c.holdZ; leash = 1.5; engage = 5; }
    else if (c.order === 'barricade' && c.barricade >= 0) { const th = sim.arena.thresholds[c.barricade]; if (th) { ax = th.inner[0]; az = th.inner[1]; } leash = 1.5; engage = 6; }
    else if (c.order === 'regroup') { leash = 2.2; engage = 0; if (sim.primaryInPlay && dist2(t.x, t.z, pt.x, pt.z) < 2.5 * 2.5) c.order = 'follow'; }
    else if (c.order === 'explore') { ax = t.x; az = t.z; engage = 8; }
    if (sim.personalValor && !sim.primaryInPlay && c.order !== 'explore') { ax = t.x; az = t.z; }
    // 3–5. pick a target: focus order → threats on the player → priority targets → nearest
    if (!aliveEnemy(sim, c.target) || c.swingT < -1.2) c.target = pickTarget(sim, c, ax, az, engage);
    if (c.order === 'focus' && aliveEnemy(sim, c.focusE)) c.target = c.focusE;
    const dA = Math.hypot(ax - t.x, az - t.z);
    if (c.target >= 0 && aliveEnemy(sim, c.target)) {
      const et = sim.world.get(c.target, 'tf')!; const ea = sim.world.get(c.target, 'actor')!; const dx = et.x - t.x, dz = et.z - t.z; const d = Math.hypot(dx, dz) || 1;
      const tooFar = c.order !== 'focus' && Math.hypot(et.x - ax, et.z - az) > engage + 2;
      if (tooFar) c.target = -1;
      else {
        t.yaw = turnToward(t.yaw, Math.atan2(dx, dz), 10 * dt);
        const reach = 2.0 + ea.radius;
        if (d > reach) { mvx = (dx / d) * speed; mvz = (dz / d) * speed; c.anim = 'run'; }
        else if (c.swingT <= 0) swing(sim, c, t, c.target);
        if (c.abilityCd <= 0 && d < 6) useAbility(sim, c, t);
      }
    }
    if (c.target < 0 || !aliveEnemy(sim, c.target)) {
      const travel = sim.companionTravelTarget(c);
      if (travel) { ax = travel.x; az = travel.z; leash = .12; }
      const distance = travel ? Math.hypot(ax - t.x, az - t.z, .01) : dA;
      if (distance > leash) { mvx = ((ax - t.x) / distance) * speed * (c.order === 'regroup' || distance > 10 ? 1.5 : 1); mvz = ((az - t.z) / distance) * speed * (c.order === 'regroup' || distance > 10 ? 1.5 : 1); c.anim = 'run'; t.yaw = turnToward(t.yaw, Math.atan2(mvx, mvz), 8 * dt); }
      else { c.anim = c.swingT > 0 ? c.anim : 'idle'; if (c.order === 'barricade' && c.barricade >= 0) tendBarricade(sim, c, dt); }
      // Field Repair / wards are still worth using out of a fight
      if (c.abilityCd <= 0 && (c.hero === 'edmund' || a.hp < a.maxHp * 0.5)) useAbility(sim, c, t);
    }
    // far behind (another zone, stuck): catch up to the player
    if (!sim.personalValor && dist2(t.x, t.z, sim.playerTf.x, sim.playerTf.z) > 26 * 26 && c.order === 'follow') { t.x = pt.x - Math.sin(sim.playerTf.yaw) * 1.5; t.z = pt.z - Math.cos(sim.playerTf.yaw) * 1.5; }
    integrateC(sim, a, t, mvx, mvz, dt);
  }
}

function pickTarget(sim: Sim, c: Companion, ax: number, az: number, engage: number): Entity {
  if (engage <= 0) return -1; const t = compTf(sim, c); const pt = sim.playerTf; let best: Entity = -1, bs = Infinity;
  for (const e of sim.enemiesNear(ax, az, engage)) {
    const en = sim.world.get(e, 'enemy')!; if (en.state === 'emerge') continue; const et = sim.world.get(e, 'tf')!;
    let s = Math.hypot(et.x - t.x, et.z - t.z);
    if ((en.tgt ?? -1) < 0 && (en.state === 'windup' || en.state === 'aim') && dist2(et.x, et.z, pt.x, pt.z) < 25) s *= 0.35; // protect the player
    else if ((en.tgt ?? -1) < 0 && dist2(et.x, et.z, pt.x, pt.z) < 16) s *= 0.6;
    if (PRIORITY.has(en.def.id)) s *= 0.5;
    if (s < bs) { bs = s; best = e; }
  }
  return best;
}

function swing(sim: Sim, c: Companion, t: Transform, target: Entity, forcedHeavy?: boolean, chosen?: AttackDef) {
  const h = HEROES[c.hero]; c.chain++; const heavy = chosen ? chosen.kind !== 'light' : forcedHeavy ?? c.chain % 3 === 0;
  let atk = chosen ?? (heavy ? h.heavy : h.lights[(c.chain - 1) % h.lights.length]);
  if (c.human && c.combatLoadout) {
    const technique = combatMoveForAttack(c.combatLoadout, c.hero, c.level, atk.name);
    if (technique && (c.combatStamina ?? 100) >= technique.extraStamina) {
      atk = { ...atk, dmg: atk.dmg * technique.damageMul };
      c.combatStamina = (c.combatStamina ?? 100) - technique.extraStamina; c.combatStaminaDelay = 0.6;
    }
  }
  // Actual selected Horde weapons retain their native reach, speed and tier.
  // Campaign continues using its authored temporary/signature controller.
  const weapon = !sim.arena.campaignCell && c.human && c.nativeCaster ? meleeProfile(c.nativeCaster) : undefined;
  if (weapon?.def) atk = { ...atk, range: atk.range * weapon.reach };
  const timing = c.human && c.nativeCaster
    ? liveAttackTiming(c.nativeCaster, atk, weapon?.speed ?? 1, c.tier)
    : { s: atk.startup, a: atk.active, r: atk.recovery };
  c.swingT = timing.s + timing.a + timing.r + (c.human ? 0 : 0.25); c.anim = heavy ? 'heavy' : `light${(c.chain - 1) % h.lights.length + 1}`;
  const morale = sim.player.consumed ? 0.85 : 1; // Wayward Consumed: companions lose heart (§26.16)
  const dmg = (weapon?.dmg ?? SIGNATURE_DMG[c.hero] ?? 13) * atk.dmg * companionDamageScale(sim, c) * morale * c.nextHitMul;
  c.nextHitMul = 1;
  c.swingMotion = { duration: c.swingT, startup: c.human ? timing.s : 0, active: timing.a, recovery: timing.r, clip: c.anim, atk, target, damage: dmg, hit: false, hitTargets: new Set(), ...(chosen ? { authoredCombo: true } : {}) };
  // AI attacks retain their established balance; their visual action starts at
  // contact, after approaching with a readied weapon. Human P2 gets a wind-up.
  if (!c.human) advanceSwing(sim, c, t, compActor(sim, c));
}

function advanceSwing(sim: Sim, c: Companion, t: Transform, a: Actor) {
  const motion = c.swingMotion; if (!motion || !c.human && motion.hit) return;
  if (c.state !== 'active' || a.stun > 0 || a.bound > 0 || c.dodgeT > 0) { delete c.swingMotion; return; }
  const elapsed = motion.duration - c.swingT;
  if (elapsed < motion.startup || elapsed >= motion.startup + motion.active) return;
  const { atk, target, damage } = motion;
  if (!motion.hit) {
    motion.hit = true;
    sim.emit({ t: 'swing', heavy: atk.kind !== 'light', x: t.x, z: t.z, yaw: t.yaw, range: atk.range, arc: atk.arc, hero: c.hero, flame: 0 });
  }
  const impactPause = c.human && motion.hitTargets.size === 0 ? meleeImpactSeconds(atk) : 0;
  const bonus = sim.hordeLessons?.meleeReach(sim.valorPool(sim.rewardOwner(c.hero, c.slot)), sim.time) ?? 0;
  for (const e of sim.enemiesNear(t.x, t.z, atk.range + 0.4 + bonus)) {
    if (motion.hitTargets.has(e)) continue;
    const et = sim.world.get(e, 'tf')!;
    if (e !== target && Math.abs(wrapAngle(Math.atan2(et.x - t.x, et.z - t.z) - t.yaw)) > (atk.arc * Math.PI / 360)) continue;
    if (!sim.arena.grid.los(t.x, t.z, et.x, et.z, 1.2)) continue;
    motion.hitTargets.add(e);
    sim.damageEnemy(e, damage * (!c.human ? 1 + 0.08 * (c.hordeTraining ?? 0) : 1), { source: 'melee', heavy: atk.kind !== 'light', knock: atk.knock * 0.5, fromX: t.x, fromZ: t.z, guardBreak: atk.guardBreak, companion: c.slot, impactPause,
      ...(motion.authoredCombo ? { knockdown: atk.knockdown, stun: atk.stun } : {}) });
  }
}

function humanTarget(sim: Sim, c: Companion, yaw: number, range: number): Entity {
  const t = compTf(sim, c); let best: Entity = -1, score = Infinity;
  for (const e of sim.enemiesNear(t.x, t.z, range)) {
    const ea = sim.world.get(e, 'actor')!, en = sim.world.get(e, 'enemy')!, et = sim.world.get(e, 'tf')!;
    if (ea.dead || en.state === 'emerge' || !sim.arena.grid.los(t.x, t.z, et.x, et.z, 1.2)) continue;
    const dx = et.x - t.x, dz = et.z - t.z, d = Math.hypot(dx, dz) || 1;
    const angle = Math.abs(wrapAngle(Math.atan2(dx, dz) - yaw));
    if (angle > 1.05 && d > 2.2) continue;
    const scoreNow = d * (1 + angle * 0.65); if (scoreNow < score) { score = scoreNow; best = e; }
  }
  return best;
}

function stepHumanRanged(sim: Sim, c: Companion, caster: Player, cmd: PlayerCommand, dt: number) {
  const view = companionSpellSim(sim, c);
  view.cmd = cmd; // Burst continuation uses this player's own aiming ray.
  if (sim.arena.campaignCell) {
    const pick = cmd.radialPick === 'magic' || cmd.radialPick === 'healing' ? cmd.radialPick : '';
    modeSwitching(view, caster, { ...emptyCommand(), radialPick: pick }, dt);
  } else {
    const { mode, lastRanged, gunSlot, meleeSlot } = caster;
    modeSwitching(view, caster, cmd, dt);
    if (caster.mode !== mode || caster.lastRanged !== lastRanged || caster.gunSlot !== gunSlot || caster.meleeSlot !== meleeSlot) delete c.bufferedAttack;
  }
  const firstHazard = sim.hazards.length;
  stepRanged(view, caster, dt, cmd, {
    guns: !sim.arena.campaignCell,
    weaponReady: c.swingT <= 0,
    tickSpellCooldowns: false,
    onSpellCast: () => { c.magicCd = .32; c.anim = 'cast'; c.idleT = 0; },
  });
  c.nativeAltCd = Math.max(0, caster.altCd);
  for (const hazard of sim.hazards.slice(firstHazard)) {
    hazard.ownerHero = c.hero; hazard.ownerCompanion = c.slot; hazard.ownerProfile = c.rewardProfile ?? null;
    hazard.combatSnapshot = snapshotCombatDamage(view.opts);
  }
  c.stealthT = Math.max(c.stealthT, caster.stealthT); caster.stealthT = 0;
  c.invulnT = Math.max(c.invulnT, caster.iframes); caster.iframes = 0;
  sim.hitstop = Math.max(sim.hitstop, view.hitstop);
}

/** P2 keeps its original light/heavy controller; a selected combo follows its authored input string. */
function humanAttack(sim: Sim, c: Companion, t: Transform, target: Entity, heavy: boolean, cmd: PlayerCommand) {
  let sequence = (c.combatWindow ?? 0) > 0 ? c.combatSequence ?? '' : '';
  sequence += heavy ? 'H' : 'L';
  const selected = c.combatLoadout && combatMoveForAttack(c.combatLoadout, c.hero, c.level,
    HEROES[c.hero].combos[heavy && cmd.sprint ? 'SH' : sequence]?.name ?? '');
  let chosen = selected && HEROES[c.hero].combos[selected.sequence];
  if (chosen?.cost && (!c.nativeCaster || !spendResource(companionSpellSim(sim, c), c.nativeCaster, chosen.cost))) chosen = undefined;
  swing(sim, c, t, target, heavy, chosen);
  c.combatSequence = sequence.slice(-4); c.combatWindow = c.swingT + 0.45;
}

function humanUltimate(sim: Sim, c: Companion, t: Transform) {
  c.ultCd = 20; c.anim = 'cast';
  sim.emit({ t: 'spellFx', id: c.hero + ':ultimate', x: t.x, y: t.y + 1.3, z: t.z });
  const base = (SIGNATURE_DMG[c.hero] ?? 13) * companionDamageScale(sim, c);
  for (const e of sim.enemiesNear(t.x, t.z, 4.5)) sim.damageEnemy(e, base * 1.8, { source: 'magic', companion: c.slot, knockdown: true, knock: 1.2, fromX: t.x, fromZ: t.z });
  sim.emit({ t: 'explosion', x: t.x, z: t.z, r: 4.5, color: HEROES[c.hero].accent });
  sim.emit({ t: 'ability', name: `${HEROES[c.hero].name} ultimate`, hero: c.hero });
}

export function companionFinisherTarget(sim: Sim, c: Companion): Entity {
  const caster = c.nativeCaster;
  if (!caster || !c.human || c.spectator || c.state !== 'active' || c.swingT > 0 || c.dodgeT > 0) return -1;
  const a = compActor(sim, c);
  if (a.stun > 0 || a.bound > 0 || a.dead) return -1;
  return findFinisherTarget(sim, c.hero, compTf(sim, c));
}

function bufferHumanMelee(c: Companion, cmd: PlayerCommand, dt: number) {
  if (cmd.aim) delete c.bufferedAttack;
  else if (cmd.heavyPress || cmd.light) c.bufferedAttack = { heavy: cmd.heavyPress, time: COMBAT_BUFFER_SECONDS };
  else if (c.bufferedAttack && (c.bufferedAttack.time -= dt) <= 0) delete c.bufferedAttack;
  if (cmd.dodge) c.bufferedDodge = COMBAT_BUFFER_SECONDS;
  else c.bufferedDodge = Math.max(0, (c.bufferedDodge ?? 0) - dt);
}

function stepHumanCompanion(sim: Sim, dt: number, c: Companion, cmd: PlayerCommand) {
  const t = compTf(sim, c), a = compActor(sim, c);
  c.combatLoadout ??= defaultCombatLoadout(c.hero);
  const caster = c.nativeCaster ??= makePlayerState(companionSpellSim(sim, c), c.hero, c.e);
  observeExecutionHealth(caster, a);
  if (caster.healingStarted !== undefined && advanceHealingCast(companionSpellSim(sim, c), caster, cmd.dodge)) {
    delete c.bufferedAttack; delete c.bufferedDodge;
    caster.blockHeld = false; caster.parryT = 99;
    integrateC(sim, a, t, 0, 0, dt);
    return;
  }
  if (advanceExecution(sim, caster, dt, cmd.dodge) || cmd.execution && !cmd.dodge && c.dodgeT <= 0 && c.swingT <= 0
    && beginExecution(sim, caster, c.level, c.slot, c.tier)) {
    delete c.bufferedAttack; delete c.bufferedDodge;
    c.idleT = 0; c.anim = 'idle';
    caster.blockHeld = false; caster.parryT = 99;
    t.vx = t.vz = 0;
    return;
  }
  const font = sim.fontChannel;
  if (caster.state === 'font' && font?.buyer === caster) {
    cancelSpellCharge(caster);
    if (!cmd.interactHeld || a.stun > 0 || a.bound > 0) sim.cancelFontChannel('released');
    else if ((font.t += dt) >= font.dur) { sim.fontChannel = null; font.apply(); caster.state = 'free'; }
    integrateC(sim, a, t, 0, 0, dt);
    return;
  }
  bufferHumanMelee(c, cmd, dt);
  if (caster?.state === 'finisher') {
    if (c.swingT > 0) { cancelSpellCharge(caster); integrateC(sim, a, t, 0, 0, dt); return; }
    caster.state = 'free'; caster.iframes = 0;
  }
  const motion = c.swingMotion;
  const recovering = !!motion && c.swingT > 0 && c.swingT <= motion.recovery;
  const defenseReady = !!motion && recovering && meleeDefenseReady(motion.duration - c.swingT,
    { s: motion.startup, a: motion.active, r: motion.recovery }, motion.hitTargets.size > 0);
  if (caster) {
    const canGuard = c.dodgeT <= 0 && (c.swingT <= 0 || defenseReady);
    caster.blockHeld = cmd.blockHeld && canGuard;
    caster.parryT = cmd.blockPress && canGuard ? 0 : caster.parryT + dt;
  }
  if (a.stun > 0 || a.bound > 0) { a.stun -= dt; a.bound -= dt; c.anim = 'hit'; cancelSpellCharge(caster); integrateC(sim, a, t, 0, 0, dt); return; }
  if (cmd.lockOn) caster.lockTarget = caster.lockTarget >= 0 ? -1 : softTarget(companionSpellSim(sim, c), t.x, t.z, cmd.camYaw, 20, Math.PI / 4);
  if (caster.lockTarget >= 0 && !aliveEnemy(sim, caster.lockTarget)) caster.lockTarget = -1;
  const h = HEROES[c.hero]; const speed = h.speed * (caster?.speedMul ?? 1);
  let [mvx, mvz] = moveWorld(cmd);
  const moving = Math.hypot(mvx, mvz) > 0.08;
  if (cmd.blockPress) t.yaw = cmd.camYaw;
  else if (cmd.firstPerson || (cmd.aim && cmd.moveYaw !== undefined)) t.yaw = turnToward(t.yaw, cmd.camYaw, 20 * dt);
  else if (moving && !cmd.blockHeld) t.yaw = turnToward(t.yaw, Math.atan2(mvx, mvz), 12 * dt);
  if ((c.bufferedDodge ?? 0) > 0 && c.dodgeT <= 0 && (c.swingT <= 0 || defenseReady) && (!caster || (c.combatStamina ?? 100) >= 10)) {
    delete c.bufferedDodge; delete c.bufferedAttack; delete c.swingMotion; c.swingT = 0;
    if (caster) { c.combatStamina = (c.combatStamina ?? 100) - 10; c.combatStaminaDelay = 0.6; }
    const l = Math.hypot(mvx, mvz) || 1; c.dodgeX = moving ? mvx / l : Math.sin(cmd.camYaw); c.dodgeZ = moving ? mvz / l : Math.cos(cmd.camYaw); c.dodgeT = 0.35;
  }
  if (defenseReady && cmd.blockHeld) { delete c.swingMotion; c.swingT = 0; }
  if (c.dodgeT > 0) { c.anim = 'dodge'; cancelSpellCharge(caster); integrateC(sim, a, t, c.dodgeX * speed * 2.2, c.dodgeZ * speed * 2.2, dt); return; }
  if (caster && cmd.interactPress && !sim.guestPrompt) {
    const target = companionFinisherTarget(sim, c);
    if (target >= 0) {
      performFinisher(sim, caster, target, c.slot);
      onFinisher(sim, companionSpellSim(sim, c));
      c.invulnT = Math.max(c.invulnT, caster.iframes); c.swingT = 0.6; c.anim = 'finisher'; c.idleT = 0;
      cancelSpellCharge(caster);
      delete c.swingMotion;
      integrateC(sim, a, t, 0, 0, dt); return;
    }
  }
  const target = humanTarget(sim, c, t.yaw, 2.8);
  const buffered = c.bufferedAttack;
  const chainLight = recovering && c.swingMotion?.atk.kind === 'light' && c.chain % h.lights.length !== 0;
  if (buffered && !cmd.blockHeld && (c.swingT <= 0 || chainLight)) {
    delete c.bufferedAttack;
    humanAttack(sim, c, t, target, buffered.heavy, cmd);
  }
  stepHumanRanged(sim, c, caster, cmd, dt);
  if (cmd.ability1 && c.abilityCd <= 0) useAbility(sim, c, t);
  if (cmd.ability2 && c.abilityCd <= 0) {
    if (c.hero === 'natalie' && caster) {
      const view = companionSpellSim(sim, c), radiance = caster.radiance;
      const ability = h.abilities[1];
      if (spendResource(view, caster, ability.cost)) {
        t.yaw = cmd.camYaw; c.abilityCd = ABILITY_CD; c.anim = 'cast';
        sim.emit({ t: 'ability', name: ability.name, hero: c.hero });
        sim.emit({ t: 'spellFx', id: 'natalie:ability2', x: t.x, y: t.y + 1.2, z: t.z });
        fireInTheHand(view, caster, applyNatalieOverload(view, caster, radiance));
      }
    } else useAbility(sim, c, t, 1);
  }
  if (cmd.ultimate && c.ultCd <= 0) humanUltimate(sim, c, t);
  if (moving) { c.anim = c.swingT > 0 || c.magicCd > 0 ? c.anim : 'run'; const pace = speed * (cmd.blockHeld ? 0.65 : 1); mvx *= pace; mvz *= pace; }
  else { mvx = mvz = 0; if (c.swingT <= 0 && c.magicCd <= 0) c.anim = 'idle'; }
  integrateC(sim, a, t, mvx, mvz, dt);
}

function useAbility(sim: Sim, c: Companion, t: Transform, which: 0 | 1 = 0) {
  c.abilityCd = ABILITY_CD; const a = compActor(sim, c); const name = COMPANION_ABILITY[c.hero];
  const base = (SIGNATURE_DMG[c.hero] ?? 13) * companionDamageScale(sim, c);
  sim.emit({ t: 'spellFx', id: c.hero + ':ability' + (which + 1), x: t.x, y: t.y + 1.3, z: t.z });
  const near = (r: number) => sim.enemiesNear(t.x, t.z, r);
  switch (c.hero) {
    case 'christian': for (const e of near(4)) sim.damageEnemy(e, base * 1.6, { source: 'melee', heavy: true, knock: 2, fromX: t.x, fromZ: t.z, knockdown: true, companion: c.slot }); sim.emit({ t: 'explosion', x: t.x, z: t.z, r: 4, color: [0.9, 0.6, 0.3] }); break;
    case 'wayward': c.tauntT = 4; for (const e of near(10)) { const en = sim.world.get(e, 'enemy')!; en.tgt = c.slot; en.tgtT = 4; } break;
    case 'natalie': sim.hazards.push({ kind: 'circle', x: t.x, z: t.z, r: 6, life: 6, maxLife: 6, dps: 0, team: 0 }); break;
    case 'edmund': { let best = -1, bd = 64; sim.arena.thresholds.forEach((th, i) => { const d = dist2(t.x, t.z, th.inner[0], th.inner[1]); if (th.segments < th.maxSegments && d < bd) { bd = d; best = i; } });
      if (best >= 0) { const th = sim.arena.thresholds[best]; sim.setBarricade(best, Math.min(th.maxSegments, th.segments + 3)); sim.emit({ t: 'barricade', ti: best, segments: th.segments, repaired: true }); } else a.hp = Math.min(a.maxHp, a.hp + a.maxHp * 0.15); break; }
    case 'bard': a.hp = Math.min(a.maxHp, a.hp + 60); break;
    case 'aseel': a.hp = Math.min(a.maxHp, a.hp + 50); for (const e of near(10)) sim.world.get(e, 'enemy')!.lostTarget = 2; break;
    case 'kayfa': for (const e of near(7)) sim.damageEnemy(e, base * 1.2, { source: 'magic', stun: 0.4, companion: c.slot }); sim.emit({ t: 'explosion', x: t.x, z: t.z, r: 7, color: [0.5, 0.7, 1] }); break;
    case 'stone': for (const e of near(9)) { const ea = sim.world.get(e, 'actor')!; ea.reveal = Math.max(ea.reveal, 6); ea.chill = Math.max(ea.chill, 6); } break;
    case 'amara': c.stealthT = 4; c.nextHitMul = 2; for (const e of near(12)) { const en = sim.world.get(e, 'enemy')!; if (en.tgt === c.slot) en.tgt = -1; } break;
    case 'walter': { const fx = t.x + Math.sin(t.yaw) * 3, fz = t.z + Math.cos(t.yaw) * 3; for (const e of near(9)) { const et = sim.world.get(e, 'tf')!; const ea = sim.world.get(e, 'actor')!; ea.knockX += (fx - et.x) * 2; ea.knockZ += (fz - et.z) * 2; } break; }
  }
  sim.emit({ t: 'message', text: `${HEROES[c.hero].name}: ${name}`, kind: 'info' });
}

function tendBarricade(sim: Sim, c: Companion, dt: number) {
  const th = sim.arena.thresholds[c.barricade]; if (th.segments >= th.maxSegments) return; const t = compTf(sim, c);
  if (sim.enemiesNear(t.x, t.z, 3).length) return; c.repairT = (c.repairT ?? 0) + dt; c.anim = 'cast';
  if (c.repairT >= 1.2) { c.repairT = 0; sim.setBarricade(c.barricade, th.segments + 1); sim.emit({ t: 'barricade', ti: c.barricade, segments: th.segments, repaired: true }); }
}

const col = { x: 0, z: 0, hit: false };
function integrateC(sim: Sim, a: Actor, t: Transform, mvx: number, mvz: number, dt: number) {
  const kd = Math.exp(-7 * dt); a.knockX *= kd; a.knockZ *= kd;
  let sx = 0, sz = 0;
  for (const e of sim.enemiesNear(t.x, t.z, 1)) { const et = sim.world.get(e, 'tf')!; const dx = t.x - et.x, dz = t.z - et.z; const d = Math.hypot(dx, dz); if (d > 1e-4) { sx += dx / d; sz += dz / d; } }
  const pt = sim.playerTf; const pdx = t.x - pt.x, pdz = t.z - pt.z;
  const pd = sim.primaryInPlay && Math.abs(t.y - pt.y) < 1.8 ? Math.hypot(pdx, pdz) : Infinity;
  if (pd < 0.9 && pd > 1e-4) { sx += pdx / pd; sz += pdz / pd; }
  const vx = mvx + a.knockX + sx * 3, vz = mvz + a.knockZ + sz * 3; t.vx = vx; t.vz = vz;
  sim.arena.grid.collide(t.x + vx * dt, t.z + vz * dt, a.radius, col, t.y + 0.05); t.x = col.x; t.z = col.z;
  t.y = sim.arena.terrainHeight?.(t.x, t.z) ?? 0; t.vy = 0;
}

// ---------------------------------------------------------------- damage, revive, rounds
/** The Half-Moon Palm-Cut (unique relic): a perfect dodge within HALF_MOON_RANGE of a companion makes both of you
 *  invulnerable for HALF_MOON_SECS (each companion in range). Returns how many companions it covered. */
export const HALF_MOON_SECS = 3, HALF_MOON_RANGE = 4;
export function halfMoon(sim: Sim): number {
  if (!sim.opts.persistentBonus.uniques.includes('half_moon')) return 0; const t = sim.playerTf; let n = 0;
  for (const c of sim.companions) { if (c.state !== 'active') continue; const ct = compTf(sim, c); if (Math.hypot(ct.x - t.x, ct.z - t.z) > HALF_MOON_RANGE) continue; c.invulnT = HALF_MOON_SECS; n++; }
  if (n) { sim.player.iframes = Math.max(sim.player.iframes, HALF_MOON_SECS); sim.emit({ t: 'message', text: 'The Half-Moon Palm-Cut: the two of you are untouchable (3 s)' }); }
  return n;
}
export function stepCompanionBleedout(sim: Sim, c: Companion, dt: number) {
  if (c.state !== 'downed') return;
  const t = compTf(sim, c), a = compActor(sim, c);
  c.downT = Math.max(0, c.downT - dt); c.anim = 'death'; t.vx = t.vz = 0;
  if (c.downT === 0) { c.state = 'out'; a.dead = true; sim.emit({ t: 'message', text: `${HEROES[c.hero].name} bled out: back next round at half strength`, kind: 'warn' }); }
}

export function hitCompanion(sim: Sim, c: Companion, dmg: number, fromX: number, fromZ: number, knock = 0.5,
  attack: { attacker?: Entity; unblockable?: boolean; guardBreak?: boolean; hazard?: boolean } = {}) {
  const a = compActor(sim, c), t = compTf(sim, c);
  if (!sim.inLocalPlay(c.e) || c.spectator || c.state !== 'active' || c.dodgeT > 0 || c.invulnT > 0 || sim.opts.godMode) return 'dodged';
  const source = attack.attacker === undefined ? undefined : sim.world.get(attack.attacker, 'tf');
  if (sim.personalValor && source && Math.abs(source.y - t.y) > 2.2 && sim.world.get(attack.attacker!, 'enemy')) return 'dodged';
  dmg *= sim.incomingDamageMultiplier() * (!c.human ? 1 - 0.06 * (c.hordeTraining ?? 0) : 1);
  const caster = c.human ? c.nativeCaster : undefined;
  const lessonKey = sim.hordeLessons ? sim.valorPool(sim.rewardOwner(c.hero, c.slot)) : '';
  const perkKey = sim.hordeFieldPerks ? sim.valorPool(sim.rewardOwner(c.hero, c.slot, c.human ? c.rewardProfile ?? null : null)) : '';
  const frontal = Math.abs(wrapAngle(Math.atan2(fromX - t.x, fromZ - t.z) - t.yaw)) < Math.PI / 3;
  if (caster && frontal && !attack.unblockable && a.bound <= 0 && a.stun <= 0) {
    const mods = c.combatOptions?.persistentBonus;
    const bonus = (meleeProfile(caster).def?.id === 'warden_sword' ? 0.05 : 0) + (sim.hordeFieldPerks?.bonus(perkKey, 'parry') ?? 0);
    if (caster.parryT <= parryWindowSeconds(mods, false, bonus)) {
      const perfect = caster.parryT <= parryWindowSeconds(mods, true, bonus);
      const lesson = perfect ? sim.hordeLessons?.perfectParry(lessonKey, sim.time, attack.attacker !== undefined) : undefined;
      if (lesson) for (const id of lesson.cues) sim.noteHordeLesson(id);
      caster.parryT = 99;
      sim.emit({ t: 'parry', perfect, x: t.x, z: t.z, companionSlot: c.slot });
      if (perfect) {
        gainResource(caster, 15); sim.addMeter(25, c.hero, c.slot); c.idleT = 0;
        sim.onHordeCombat?.(sim.rewardOwner(c.hero, c.slot, c.rewardProfile ?? null), { perfectParries: 1 });
        sim.stats.perfectParries++; sim.roundPerfectParries++;
        if (c.hero === 'christian') caster.flame = Math.min(4, caster.flame + 1);
      }
      if (attack.attacker !== undefined) {
        const enemy = sim.world.get(attack.attacker, 'enemy');
        if (enemy && enemy.state !== 'dead') {
          enemy.state = 'stagger'; enemy.t = perfect ? 1.2 : 0.4;
          if (perfect) {
            enemy.ripostable = 1.4 + (lesson?.riposte ?? 0);
            sim.awardCombatValor(attack.attacker, 'parry', c.slot);
          }
          sim.releaseTokens(attack.attacker);
        }
      }
      if (perfect && c.combatOptions) onPerfectParry(companionSpellSim(sim, c), attack.attacker ?? null);
      return perfect ? 'perfect' : 'parried';
    }
    if (caster.blockHeld && c.swingT <= 0) {
      const cost = attack.guardBreak ? 100 : clamp(dmg * 1.2, 5, 25);
      c.combatStamina = Math.max(0, (c.combatStamina ?? 100) - cost); c.combatStaminaDelay = 0.6;
      sim.emit({ t: 'block', x: t.x, z: t.z, broke: c.combatStamina === 0, companionSlot: c.slot });
      if (c.combatStamina > 0) return 'blocked';
      dmg *= 0.5;
    }
  }
  if (!attack.hazard) dmg *= 1 - (sim.hordeFieldPerks?.bonus(perkKey, 'protection') ?? 0);
  if (caster) dmg = absorbHeroSpellWard(sim, caster, dmg);
  if (caster && caster.mercyShield > 0) { const absorbed = Math.min(caster.mercyShield, dmg); caster.mercyShield -= absorbed; dmg -= absorbed; }
  dmg = sim.hordeLessons?.absorb(lessonKey, sim.time, dmg) ?? dmg;
  knock *= (1 - (sim.hordeFieldPerks?.bonus(perkKey, 'anchor') ?? 0)) * (sim.hordeLessons?.knockback(lessonKey, sim.time) ?? 1);
  dmg = Math.max(0, Math.min(a.hp, dmg));
  a.hp -= dmg; a.flash = 0.1; c.lastHurtT = sim.time; const l = Math.hypot(t.x - fromX, t.z - fromZ) || 1; a.knockX += ((t.x - fromX) / l) * knock * 3; a.knockZ += ((t.z - fromZ) / l) * knock * 3;
  if (dmg > 0) {
    if (caster) { caster.killsNoHit = 0; cancelHealingCast(caster); resetExecutionStreak(caster); }
    sim.stats.companionDamageTaken += dmg;
    if (!attack.hazard || sim.time - (c.lastFireCue ?? -Infinity) >= 0.5 || a.hp <= 0) {
      if (attack.hazard) c.lastFireCue = sim.time;
      sim.addMeter(-c.meter * 0.25, c.hero, c.slot);
      if (c.human) sim.emit({ t: 'hurt', dmg, fromX, fromZ, src: attack.attacker !== undefined ? sim.world.get(attack.attacker, 'enemy')?.def.id : 'hazard', companionSlot: c.slot });
    }
  }
  if (sim.player.hero === 'wayward') sim.player.grief = Math.min(100, sim.player.grief + dmg * 0.6); // Grief fills when companions are hurt (§5.2)
  if (a.hp <= 0) { delete c.swingMotion; a.hp = 0; c.state = 'downed'; c.downT = DOWN_TIME; for (const e of sim.world.query('enemy')) { const en = sim.world.get(e, 'enemy')!; if (en.tgt === c.slot) { en.tgt = -1; en.tgtT = 0; } }
    sim.emit({ t: 'message', text: `${HEROES[c.hero].name} is down! Hold Interact beside them to revive (30 s)`, kind: 'warn' }); sim.emit({ t: 'bark', trigger: 'companion_down', speaker: c.hero }); }
  return 'hit';
}
export function reviveCompanion(sim: Sim, c: Companion, frac = 0.5) {
  const reviveValor = c.human && c.state === 'downed' ? c.combatOptions?.persistentBonus.reviveValor ?? 0 : 0;
  delete c.swingMotion;
  const a = compActor(sim, c); c.state = 'active'; a.dead = false; a.hp = Math.max(1, a.maxHp * frac); c.downT = 0; c.target = -1;
  if (reviveValor > 0) {
    const t = compTf(sim, c);
    sim.addValor(reviveValor, t.x, t.z, '', sim.rewardOwner(c.hero, c.slot, c.rewardProfile ?? null));
  }
  sim.emit({ t: 'message', text: `${HEROES[c.hero].name} is back on their feet`, kind: 'info' });
}
/** heals the player receives that companions share (Christian's Shared Bread passive, the Shared-Bread Lamp) */
export function shareHeal(sim: Sim, frac: number) {
  for (const c of sim.companions) if (c.state === 'active') { const a = compActor(sim, c); a.hp = Math.min(a.maxHp, a.hp + a.maxHp * frac); }
}
export function companionsRoundStart(sim: Sim) {
  const pt = sim.playerTf;
  for (const c of sim.companions) if (c.state === 'out') { const t = compTf(sim, c); t.x = t.px = pt.x + (c.slot ? 1.4 : -1.4); t.z = t.pz = pt.z - 1.2; reviveCompanion(sim, c, 0.5); }
}
export function companionsRoundEnd(sim: Sim, recovery: number) {
  for (const c of sim.companions) if (c.state === 'active') { const a = compActor(sim, c); a.hp = Math.min(a.maxHp, a.hp + a.maxHp * recovery); }
}

// ---------------------------------------------------------------- enemy side
/** which actor an enemy goes for: -1 = the player, else a companion slot. Sticky for 1.5 s; never rolls the rng. */
export function enemyTarget(sim: Sim, e: Entity, t: Transform, dt: number): number {
  const en = sim.world.get(e, 'enemy')!;
  const preferred = sim.preferredEnemyTarget(e);
  if (preferred !== undefined) {
    en.tgt = preferred === sim.player.e ? -1 : sim.companions.findIndex(c => c.e === preferred);
    return en.tgt;
  }
  if (!sim.companions.length) return -1;
  en.tgtT = (en.tgtT ?? 0) - dt;
  const cur = en.tgt ?? -1; const curC = cur >= 0 ? sim.companions[cur] : null;
  if (curC ? !targetable(sim, curC) : !sim.primaryInPlay) en.tgt = -1;
  else if ((en.tgtT ?? 0) > 0) return cur;
  const pt = sim.playerTf; let best = -1, bs = sim.primaryInPlay ? Math.hypot(pt.x - t.x, pt.z - t.z) : Infinity;
  for (const c of sim.companions) { if (!targetable(sim, c)) continue; const ct = compTf(sim, c); const d = Math.hypot(ct.x - t.x, ct.z - t.z) * (c.tauntT > 0 ? 0.3 : 1.35); if (d < bs) { bs = d; best = c.slot; } }
  en.tgt = best; en.tgtT = 1.5; return best;
}

// ---------------------------------------------------------------- Duo Strikes
/** called by damageEnemy for every hit that leaves its target staggered or knocked down */
export function noteDuoHit(sim: Sim, e: Entity, by: number) {
  if (!sim.opts.duoStrikes || sim.duoCd > 0 || !sim.companions.length) return;
  const m = sim.duoMark; sim.duoMark = { e, t: sim.time, by };
  if (!m || m.e !== e || sim.time - m.t > DUO_WINDOW || (m.by < 0) === (by < 0)) return;
  const c = sim.companions[by < 0 ? m.by : by]; if (!c || c.state !== 'active') return;
  const name = DUO_STRIKES[duoKey(sim.player.hero, c.hero)]; if (!name) return;
  sim.duoCd = DUO_CD; sim.duoMark = null; sim.stats.duoStrikes = (sim.stats.duoStrikes ?? 0) + 1;
  const et = sim.world.get(e, 'tf')!; const pt = sim.playerTf;
  sim.emit({ t: 'message', text: `Duo Strike: ${name}`, kind: 'big' }); sim.emit({ t: 'ability', name, hero: sim.player.hero }); sim.hitstop = 0.1;
  const base = 40 * (1 + 0.1 * Math.max(0, sim.round - 1));
  switch (name) {
    case 'Raise Their Lights': { // reveal + conceal: the party is hidden 6 s and a line ahead is disclosed; no damage beam
      for (const o of sim.world.query('enemy')) { const en = sim.world.get(o, 'enemy')!; if (!sim.world.get(o, 'actor')!.dead) { en.lostTarget = Math.max(en.lostTarget, 6); sim.releaseTokens(o); } }
      const yaw = Math.atan2(et.x - pt.x, et.z - pt.z);
      for (const o of sim.enemiesNear(pt.x, pt.z, 16)) { const ot = sim.world.get(o, 'tf')!; if (Math.abs(wrapAngle(Math.atan2(ot.x - pt.x, ot.z - pt.z) - yaw)) < 0.35) sim.world.get(o, 'actor')!.reveal = Math.max(sim.world.get(o, 'actor')!.reveal, 6); }
      sim.revealLine = { x: pt.x, z: pt.z, yaw, t: 6 }; break; }
    case 'Stand by My Chronology': sim.damageEnemy(e, base * 2, { source: 'melee', heavy: true, knockdown: true, fromX: pt.x, fromZ: pt.z, kind: 'duo' }); if (!sim.world.get(e, 'actor')!.dead) sim.damageEnemy(e, base * 2, { source: 'melee', heavy: true, fromX: pt.x, fromZ: pt.z, kind: 'duo' }); break;
    case 'The Eastern Lamp': for (const o of sim.enemiesNear(et.x, et.z, 7)) { const ot = sim.world.get(o, 'tf')!; const oa = sim.world.get(o, 'actor')!; oa.knockX += (et.x - ot.x) * 2.5; oa.knockZ += (et.z - ot.z) * 2.5; oa.stun = Math.max(oa.stun, 1); sim.damageEnemy(o, base, { source: 'magic', kind: 'duo' }); } sim.emit({ t: 'explosion', x: et.x, z: et.z, r: 7, color: [1, 0.85, 0.4] }); break;
    case 'Strike the Bindings': sim.breakTether('severed'); for (const o of sim.enemiesNear(et.x, et.z, 8)) { const oe = sim.world.get(o, 'enemy')!; const oa = sim.world.get(o, 'actor')!; oa.bound = 0; if (oe.def.faction === 'servant') sim.damageEnemy(o, base * 2.5, { source: 'magic', kind: 'duo', stun: 1 }); } sim.emit({ t: 'explosion', x: et.x, z: et.z, r: 8, color: [0.5, 0.75, 1] }); break;
  }
}
