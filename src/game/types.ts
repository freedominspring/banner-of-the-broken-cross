import type { EnemyDef, MaskId } from './data/enemies';
import type { AttackDef, HeroId } from './data/heroes';
import type { WeaponDef } from './data/weapons';
import type { LampId } from './data/lamps';
import type { CombatDamageSnapshot } from './combat-stats';
import type { Entity } from '../engine/ecs';
import type { HordeEnemyId, HordeKillCredit } from './horde-kills';

export interface Transform { x: number; y: number; z: number; px: number; py: number; pz: number; yaw: number; vx: number; vy: number; vz: number; }
/** A reward belongs to the caster at launch/hit time, never a reusable party slot. */
export interface RewardOwner { hero: HeroId; companion: number; profileId?: string | null; valorPool?: string }
export interface Actor {
  team: 0 | 1; hp: number; maxHp: number; radius: number; height: number;
  flash: number; hitstop: number; knockX: number; knockZ: number; dead: boolean; deadT: number;
  burn: number; burnDps: number; chill: number; bound: number; stun: number; reveal: number;
  /** The strongest active burn keeps its reward identity independently of later hits. */
  burnOwner?: RewardOwner;
}
export type EnemyState = 'emerge' | 'breach' | 'chase' | 'circle' | 'windup' | 'strike' | 'recover' | 'stagger' | 'knockdown' | 'aim' | 'dead';
export interface Enemy {
  /** Authored campaign skin on the same combat controller. */
  model?: string;
  hordeSpecialist?: import('./horde-specialists').HordeSpecialistId;
  specialistTarget?: { x: number; y: number; z: number };
  specialistAlly?: Entity;
  specialistBeat?: number;
  specialistBoostUntil?: number;
  /** v0.6: hook-blade record target / disarm timer / robe empowerment stacks */
  /** §7 companions: -1/undefined = the player, else the companion slot this enemy is after (sticky tgtT s) */
  tgt?: number; tgtT?: number;
  record?: string; recordT?: number; recordWalk?: number; disarmed?: number; smoke?: number;
  def: EnemyDef; state: EnemyState; t: number; token: 0 | 1 | 2; elite: boolean; mask?: MaskId;
  threshold: number; dmg: number; speed: number; guardBroken: number; strafeDir: number; repath: number;
  lostTarget: number; finisherT: number; ripostable: number; empowered: number; lastHitBy: string; anim: string; animT: number; knockbackT: number;
  telegraphKind: 'white' | 'red' | 'yellow'; spawnX: number; spawnZ: number; wanderX: number; wanderZ: number; burstLeft: number;
  /** Per-target combat Valor opportunities already paid. */
  valorAwards?: number;
  /** behind-the-line orcs posture/circle; set by token arbiter */
}
export interface Projectile {
  /** Explicit spell art and reward identity survive story switches / co-op. */
  spell?: string; ownerHero?: HeroId; ownerCompanion?: number; ownerProfile?: string | null;
  combatSnapshot?: CombatDamageSnapshot;
  team: 0 | 1; kind: 'arrow' | 'sphere' | 'knife' | 'ember' | 'crescent' | 'bolt' | 'palm' | 'rubble' | 'tankard' | 'oil' | 'garrow' | 'gknife' | 'chains' | 'thread' | 'seeker' | 'chain' | 'bead' | 'spark' | 'wrench';
  dmg: number; life: number; radius: number; pierce: number; hitList: Entity[]; homing: Entity; turn: number;
  headMult?: number;
  launchOrigin?: { x: number; z: number };
  mark?: number;
  spellRebate?: { claimed: boolean };
  /** Wayward perfect parry vs magic: the spell hangs on the blade until the choice resolves (Turn Aside / Send Back) */
  pending?: number;
  reflectable: boolean; absorbable: boolean; owner: Entity; gravity: number; knock: number; stun: number; dispel: boolean; eatsProjectiles: boolean; color: [number, number, number];
}
export type InventoryPickupResult = 'accepted' | 'full' | 'ignored';
export interface Pickup { kind: 'health' | 'weapon' | 'ammo' | 'slip' | 'gear'; value: number; weapon?: string; life: number; item?: import('./meta/loot').Item; owner?: RewardOwner; }
export interface Hazard { spell?: string; ownerHero?: HeroId; ownerCompanion?: number; ownerProfile?: string | null; combatSnapshot?: CombatDamageSnapshot; kind: 'fire' | 'road' | 'circle' | 'anchor' | 'chains' | 'ranks' | 'bead' | 'rite'; fake?: boolean; x: number; z: number; r: number; life: number; maxLife: number; dps: number; team: 0 | 1; yaw?: number; len?: number; }

export interface Components extends Record<string, unknown> {
  tf: Transform; actor: Actor; enemy: Enemy; proj: Projectile; pickup: Pickup;
}

export interface GunState { def: WeaponDef; mag: number; reserve: number; heat: number; overheat: number; reloadT: number; reloadDur: number; reloadEmpty: boolean; magIn: boolean; activeTried: boolean; bloom: number; lastShot: number; shotIndex: number; cooldown: number; dmgBuff: number; burstLeft: number; tier: number; first: boolean; fireBufferedUntil?: number; }
export interface Spoil { def: WeaponDef; tier: number; gun?: GunState; inventoryUid?: string; durability?: number; }

export type PlayerState = 'free' | 'attack' | 'charge' | 'dodge' | 'hit' | 'finisher' | 'ability' | 'down' | 'dead' | 'font';
export type CombatMode = 'melee' | 'gun' | 'magic';

/** Meter and fixed Perfect window belong to one hero in one player/companion slot. */
export interface PerfectState {
  meter: number; tier: number; lastKillTypes: string[]; idleT: number;
  perfectUntil: number; perfectArmed: boolean; perfectKills: number; perfectBonusValor: number;
}
export const newPerfectState = (): PerfectState => ({ meter: 0, tier: 0, lastKillTypes: [], idleT: 0, perfectUntil: 0, perfectArmed: true, perfectKills: 0, perfectBonusValor: 0 });

export interface Player extends PerfectState {
  /** Focus / Radiance / Grief gain multiplier from persistent mods */
  resGain: number;
  e: Entity; hero: HeroId; state: PlayerState; t: number;
  stamina: number; staminaDelay: number; winded: number; focus: number; focusMax: number; grief: number;
  attack: AttackDef | null; chain: number; seq: string; hitList: Set<Entity>; comboWindow: number; attackDmgMul: number;
  attackPhases?: import('./combat-timing').AttackPhases; attackImpactSpent?: boolean;
  executionProgress?: import('./execution').ExecutionProgress;
  execution?: import('./execution').ExecutionChain;
  chargeT: number; bufLight: number; bufHeavy: number; bufDodge: number;
  blockHeld: boolean; parryT: number; blockT: number; dodgeT: number; dodgeDir: [number, number]; iframes: number; perfectDodgeCd: number; slowmo: number;
  flame: number; flameHits: number; devour: number; anchor: { x: number; z: number; t: number } | null; ultT: number;
  jest: number; wrath: number; mercyShield: number; showman: number; killsNoHit: number;
  radiance: number; radianceMax: number; overloadFlash: number; circle: number;
  rubble: number; tankards: number;
  mode: CombatMode; lastRanged: 'gun' | 'magic'; meleeSlot: -1 | 0 | 1; gunSlot: 0 | 1; spoils: (Spoil | null)[]; signatureTier: number;
  swapT: number; aiming: boolean; adsT: number; shoulder: 1 | -1; fireCd: number; altCd: number;
  sprintToFire?: number;
  lamps: LampId[]; interactT: number; interactTarget: string | null; hasSlip: boolean; sparkCd: number;
  downT: number; lockTarget: Entity; finisherTarget: Entity; abilityName: string;
  speedMul: number; dmgTakenRecently: number; hurtFlash: number; lastFireCue?: number;
  // v0.6 kit state (§26.15–17)
  lastHurtT: number; plunge: boolean; castCharge: number; mercyPts: number; wrathPts: number; wrathFullT: number; consumed: boolean;
  castChargeSlot?: 'main' | 'alternate';
  magicSelection?: 'healing';
  healingXp: number;
  healingStarted?: number;
  healingReadyAt?: number;
  masterySpellCooldowns?: Map<string, number>;
  lastSpellHitReturn?: number;
  numbT: number; lastStandUsed: boolean; /** Edmund: rounds survived without a barricade falling (the list of names, +1% DR each, max 15) */ names: number; shotsSinceRepair?: number;
  /** recruit kits (src/game/recruits.ts) */ hasteT: number; stealthT: number; nextHitMul: number; markE: Entity; beamTarget: Entity; beamRamp: number; bardHits: number; holdT: number; finisherAvail: Entity; disarmAvail: Entity;
  belt: import('./data/consumables').BeltSlot[]; beltSel: number; healOverT: number; saltT: number;
  /** Wayward: times of recent Send Backs (3 within 10s → Consumed) */
  sendBacks: number[]; pingT: number; pingX: number; pingZ: number; pingE: Entity;
}

export interface PlayerCommand {
  moveX: number; moveY: number; camYaw: number; camPitch: number; device: 'kbm' | 'pad' | 'touch';
  /** Screen-relative movement basis. Headless commands can use their own camera yaw. */
  moveYaw?: number;
  /** Use the first-person firearm view for free look and the shot ray. ADS still uses aim. */
  firstPerson?: boolean;
  /** camera eye position (aim ray origin, §4.11 parallax fix); NaN = use muzzle */
  eyeX: number; eyeY: number; eyeZ: number;
  light: boolean; heavyPress: boolean; heavyHeld: boolean; blockPress: boolean; blockHeld: boolean; dodge: boolean; sprint: boolean;
  /** One melee streak execution input edge. */
  execution?: boolean;
  aim: boolean; firePress: boolean; fireHeld: boolean; alt: boolean; reload: boolean;
  /** Optional for legacy/headless commands; held Alternate supports a relocated charged spell. */
  altHeld?: boolean;
  ability1: boolean; ability2: boolean; ultimate: boolean; interactPress: boolean; interactHeld: boolean; lockOn: boolean;
  /** pad: the 0.4s X hold that disambiguated tap/hold already counts as the purchase confirm */
  interactPrimed: boolean;
  jump: boolean; cycleMode: number; quickSwap: boolean; swapInMode: boolean; quickMelee: boolean; swapMelee: boolean; cycleRanged: boolean; shoulderSwap: boolean;
  /** consumable belt: direct slot 0–3 (KB 3–6) or -1; pad cycle (D-pad → tap) and use (D-pad ↓) */
  consumable: number; consumableCycle: boolean; consumableUse: boolean;
  /** radials (§22.2–22.3): open while held; the client resolves the slice and sends the pick on release */
  weaponRadial: boolean; companionRadial: boolean; radialPick: string; companionOrder: string;
  /** Ping / marker (Z, optional RB double-tap) */
  ping: boolean;
}
export const emptyCommand = (): PlayerCommand => ({
  moveX: 0, moveY: 0, camYaw: 0, camPitch: 0, device: 'kbm', eyeX: NaN, eyeY: NaN, eyeZ: NaN, light: false, heavyPress: false, heavyHeld: false, blockPress: false, blockHeld: false, dodge: false, sprint: false,
  aim: false, firePress: false, fireHeld: false, alt: false, altHeld: false, reload: false, ability1: false, ability2: false, ultimate: false, interactPress: false, interactHeld: false, lockOn: false, interactPrimed: false,
  jump: false, cycleMode: 0, quickSwap: false, swapInMode: false, quickMelee: false, swapMelee: false, cycleRanged: false, shoulderSwap: false,
  consumable: -1, consumableCycle: false, consumableUse: false, weaponRadial: false, companionRadial: false, radialPick: '', companionOrder: '', ping: false,
});

/** Owner-attributed counters used by Horde rewards and signature feats. */
export interface HordeCombatCounters {
  meleeKills: number;
  gunKills: number;
  magicKills: number;
  finishers: number;
  perfectParries: number;
  revealedKills: number;
  backstabs: number;
  blueChains: number;
}

export interface CombatFeedbackOwner { actor: Entity; seat: 'primary' | 'guest' }

export type SimEvent =
  | { t: 'spellFx'; id: string; x: number; y: number; z: number; scale?: number; phase?: 'cast' | 'impact' }
  | { t: 'visionSound'; kind: 'water' | 'thunder' | 'leviathan' }
  | { t: 'silver'; amount: number; hero: HeroId; x: number; y?: number; z: number; companion?: number; profileId?: string | null }
  | { t: 'hit'; x: number; y: number; z: number; dmg: number; crit: boolean; weak: boolean; mat: 'flesh' | 'metal' | 'smoke'; killed: boolean; source: 'melee' | 'gun' | 'magic' | 'other'; heavy: boolean; blocked?: boolean; companionSlot?: number; feedback?: CombatFeedbackOwner }
  | { t: 'swing'; heavy: boolean; x: number; z: number; yaw: number; range: number; arc: number; hero: HeroId; flame: number }
  | { t: 'parry'; perfect: boolean; x: number; z: number; companionSlot?: number }
  | { t: 'block'; x: number; z: number; broke: boolean; companionSlot?: number }
  | { t: 'dodge'; perfect: boolean }
  | { t: 'hurt'; dmg: number; fromX: number; fromZ: number; src?: string; companionSlot?: number }
  | { t: 'shot'; gun: string; sound: string; ox: number; oy: number; oz: number; ex: number; ey: number; ez: number; tracer: boolean; color: [number, number, number]; trauma: number; ads: boolean; mag: number; magMax: number; /** World FX position for a first-person trace originating at the eye. */ muzzle?: [number, number, number]; companionSlot?: number; extraPellets?: { x: number; y: number; z: number; tracer: boolean }[] }
  | { t: 'recoil'; pitch: number; yaw: number; companionSlot?: number }
  | { t: 'reload'; stage: 'start' | 'magout' | 'magin' | 'chamber' | 'active' | 'activeFail' | 'shell' | 'vent' | 'overheat'; gun: string }
  | { t: 'dryfire' }
  | { t: 'draw'; weapon: string; first: boolean; gun: boolean }
  | { t: 'cast'; kind: string; x: number; y: number; z: number }
  | { t: 'ping'; x: number; z: number; e: Entity }
  | { t: 'douse'; x: number; z: number }
  | { t: 'telegraph'; e: Entity; kind: 'white' | 'red' | 'yellow'; x: number; z: number }
  | { t: 'enemyDeath'; e: Entity; x: number; z: number; bodyless: boolean; id: string; perfect?: boolean; feedback?: CombatFeedbackOwner;
      hordeKill?: { id: HordeEnemyId; owner: RewardOwner; total: number; credit: HordeKillCredit } }
  | { t: 'spawn'; e: Entity; id: string }
  | { t: 'roundStart'; round: number; special: string | null }
  | { t: 'roundEnd'; round: number; bonus: number }
  | { t: 'valor'; amount: number; x: number; z: number; reason?: 'parry' | 'guard' | 'weak' }
  | { t: 'purchase'; what: string; cost: number }
  | { t: 'denied'; reason: string; companionSlot?: number }
  | { t: 'door'; id: string; name: string; material: 'wood' | 'stone' | 'gate'; open: boolean }
  | { t: 'message'; text: string; cue?: 'ui.form'; kind?: 'info' | 'warn' | 'big' }
  | { t: 'tier'; tier: number }
  | { t: 'explosion'; x: number; z: number; r: number; color: [number, number, number] }
  | { t: 'finisher'; x: number; z: number; riposte?: boolean; companionSlot?: number }
  | { t: 'riposte'; x: number; y: number; z: number; companionSlot?: number }
  | { t: 'heroTechnique'; kind: 'blue_chain' | 'flank_shot'; x: number; y: number; z: number; companionSlot?: number; radiance?: number }
  | { t: 'ability'; name: string; hero: HeroId }
  | { t: 'barricade'; ti: number; segments: number; repaired: boolean }
  | { t: 'catalogue'; stage: 'roll' | 'reveal' | 'wrong' | 'taken'; weapon?: string; x: number; z: number }
  | { t: 'lamp'; id: LampId }
  | { t: 'bark'; trigger: string; speaker?: string }
  | { t: 'playerDown' } | { t: 'playerRevive' } | { t: 'loot'; name: string; rarity: string }
  | { t: 'runOver'; reason: 'dead' | 'extracted' | 'demoComplete' | 'abandoned' };
