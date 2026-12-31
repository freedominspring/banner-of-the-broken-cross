// The horde-mode simulation. Pure TypeScript, no DOM: runs in the browser and headless (tests, bot).
import { newSetPiece, stepSetPiece, setPieceRoundStart, setPieceRoundEnd, type SetPieceId } from './setpieces';
import { onPlayerKill } from './talents';
import { isRecruitKit, recruitDamageMod } from './recruits';
import { BattleTally } from './battle-tally';
import { hordeEnemyId, noteHordeKill, type HordeEnemyId, type HordeKillBreakdown, type HordeKillCredit } from './horde-kills';
import type { HordeRunReceipt } from './horde-run-receipt';
import { giveConsumable } from './belt';
import { collectHordeAmmo } from './horde-ammo';
import { canExecuteEnemy, recordExecutionKill } from './execution';
import { FACTIONS } from './data/enemies';
import { World, type Entity } from '../engine/ecs';
import { FlowField, SpatialHash } from '../engine/grid';
import { Rng, clamp, dist2, wrapAngle } from '../engine/math';
import { buildArena, setBarricade, setDoorOpen, ZONES, zoneIndex, START_ZONE, BOSS_ZONE, type Arena, type Interactable, type Faction } from './map';
import { ENEMIES, MASKS, compositionFor, leadFaction, FACTION_LEAD_SHARE, type EnemyId, type MaskId } from './data/enemies';
import { healthDropChance, healthDropValue } from './data/drops';
import { magicLevelMultiplier } from './data/magic';
import { HEROES, type HeroId } from './data/heroes';
import { totalEnemies, maxAlive, hpMult, bossHpMult, dmgMult, speedMult, spawnInterval, eliteChance, isBossRound, isSpecialRound, bossTier, bossExtra, INTERMISSION } from './data/rounds';
const ordinal = (n: number) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
import type { Components, Enemy, Hazard, Player, PlayerCommand, SimEvent, Actor, PerfectState, RewardOwner, HordeCombatCounters } from './types';
import { HORDE_SPECIALISTS, specialistDefinition, type HordeSpecialistId } from './horde-specialists';
import { HORDE_LESSONS, type HordeLessons, type HordeLessonId } from './horde-lessons';
import { emptyCommand, newPerfectState } from './types';
import { MASK_OPEN_DAMAGE_SCALE, MASK_RETURN_HEALTH_SCALE, MASK_RETURN_PAIRS, maskReinforcements, maskThreatBudget } from './horde-mask-plan';
import type { HordeExtractionChoice, HordeExtractionMilestone, HordeExtractionRound } from './horde-extraction';
import { markFullHordeLoot, type HordeLootAction, type HordeLootChoice } from './horde-loot-choice';
import { stepPlayer, makePlayer, playerTakeHit, giveWeapon } from './player';
import { regenerateArcanaHealth } from './arcana-regeneration';
import { stepEnemies } from './enemy';
import { stepProjectiles } from './projectiles';
import { stepInteract, makeDoorInteractables } from './interact';

import { NO_MODS, type Mods } from './meta/mods';
import { dropFor, itemLevel, type Item } from './meta/loot';
import { omenEffects } from './meta/omens';
import type { HeroAttributes } from './meta/save';
import { sanitizeCombatLoadout, type HeroCombatLoadout } from './meta/combat-loadout';
import { newSecretState, stepSecret, secretRoundStart, secretRoundEnd } from './secrets';
import type { LampId } from './data/lamps';
import { spawnCompanions, stepCompanions, companionsRoundStart, companionsRoundEnd, noteDuoHit, shareHeal, enemyCountMul, hitCompanion, targetable, compActor, compTf, type Companion, type CompanionSpec } from './companions';
import { enemySilver } from './meta/character-inventory';
import { isFirearm } from './data/weapons';
import { combatDamageMultiplier, resolveCombatStats, snapshotDamageMultiplier, type CombatDamageSnapshot } from './combat-stats';
import { BLUE_CHAIN_MULTIPLIER, FLANK_SHOT_MULTIPLIER, HeroTechniques, isBackstabHit, isFlankShot, natalieSpellFamily, specializationForHit } from './hero-techniques';
export interface SimOptions { hero: HeroId; seed?: number; heroLevel?: number; heroAttributes?: HeroAttributes; skills?: string[]; rank?: number; demo?: boolean; difficulty?: 'pilgrim' | 'warden' | 'vigil' | 'legend'; startRound?: number; godMode?: boolean; startValor?: number; persistentBonus?: Partial<Mods>; arena?: Arena; /** §7 AI companions (max 2) */ companions?: CompanionSpec[]; /** Rank 12: Duo Strikes */ duoStrikes?: boolean; /** §16 Omens (ids from meta/omens) */ omens?: string[]; /** §17.2 Map Secrets this profile has completed */ secretsDone?: string[]; /** Weekly Pilgrimage: the ISO week this seeded run counts for */ pilgrimage?: string; /** §6 recruitment set piece this run opens with */ setPiece?: SetPieceId | '' }
export interface RoundSummary { round: number; kills: number; meleeKills: number; gunKills: number; magicKills: number; finishers: number; perfectParries: number; perfectKills: number; perfectBonusValor: number; valor: number; bonus: number; points: number }
export interface SimOptions { combatLoadout?: HeroCombatLoadout; healingXp?: number; noHordeFirearms?: boolean }
export type Phase = 'intermission' | 'combat' | 'over';
export const PERFECT_DURATION = 30, PERFECT_KILL_BONUS = 0.5;
const COMBAT_VALOR = {
  pressure: { flag: 1, amount: 10 }, weak: { flag: 2, amount: 12 }, guard: { flag: 4, amount: 18 }, parry: { flag: 8, amount: 25 },
} as const;
interface EnemyHit {
  source: 'melee' | 'gun' | 'magic' | 'other';
  hero?: HeroId; profileId?: string | null; companion?: number; combatSnapshot?: CombatDamageSnapshot;
  crit?: boolean; weak?: boolean; heavy?: boolean; riposte?: boolean;
  fromX?: number; fromZ?: number; launchOrigin?: { x: number; z: number };
  knock?: number; guardBreak?: boolean; knockdown?: boolean; stun?: number; hitstop?: number; impactPause?: number;
  ignoreBlock?: boolean; kind?: string; y?: number; noValor?: boolean; playerTrap?: boolean;
}
export interface EnemyKillContext { revealed: boolean; backstab: boolean; playerTrap?: boolean }
type StagedMaskFight = { pair: number; masksSpawned: number; reinforcing: boolean };

const PERFECT_FIELDS = ['meter', 'tier', 'lastKillTypes', 'idleT', 'perfectUntil', 'perfectArmed', 'perfectKills', 'perfectBonusValor'] as const;


export class Sim {
  world = new World<Components>(['tf', 'actor', 'enemy', 'proj', 'pickup']);
  arena: Arena; flow: FlowField; rng: Rng; hash = new SpatialHash(2); events: SimEvent[] = [];
  player: Player; opts: Required<Omit<SimOptions, 'persistentBonus' | 'arena'>> & { persistentBonus: Mods; arena?: Arena };
  /** Persistent carried gear; the client binds this to the saved Horde carry. */
  pack: Item[] = []; private packLimit = Number.POSITIVE_INFINITY; lootRng: Rng; charcoalHits = 0; charcoalT = 0;
  onInventoryCapacity?: () => number;
  get packMax() { return this.onInventoryCapacity?.() ?? this.packLimit; }
  set packMax(capacity: number) { this.packLimit = capacity; }
  /** round in which the Scouting Slip was last bought (once per round, v0.7) */
  scoutingRound = -1;
  /** weapon radial open (client) */
  radialSlow = false;
  time = 0; round = 0; phase: Phase = 'intermission'; phaseT = 8; valor = 0; totalValor = 0;
  toSpawn = 0; spawned = 0; killsRound = 0; kills = 0; roundMeleeKills = 0; roundGunKills = 0; roundMagicKills = 0; roundFinishers = 0; roundPerfectParries = 0; roundValor = 0; lastRoundSummary: RoundSummary | null = null; spawnTimer = 0; lastEliteSpawn = -99; special: string | null = null;
  hitstop = 0; timeScale = 1; repairValorRound = 0; extractOpen = false; outcome: 'dead' | 'extracted' | 'demoComplete' | 'abandoned' | null = null;
  impactPauseEnabled = true;
  hazards: Hazard[] = []; interactables: Interactable[]; catalogue = { state: 'idle' as 'idle' | 'rolling' | 'ready', t: 0, weapon: '', desk: 'catalogue_1', uses: 0, paid: 0, owner: undefined as RewardOwner | undefined };
  guestPrompt: { id: string; text: string; cost: number; hold: boolean } | null = null;
  tokens = { melee: new Set<Entity>(), ranged: new Set<Entity>() };
  private stagedMasks: StagedMaskFight | null = null;
  private maskOpeningReady = new WeakMap<Enemy, number>();
  trapCd: Record<string, number> = {}; flowTimer = 0; flowCell = -1; bossAlive = 0; bossTotal = 0; bossMax = 0;
  private readonly trackedBosses = new WeakSet<Enemy>();
  /** hit chain: hits landed without a 3s gap or taking damage (results screen shows the best) */
  combo = 0; comboT = 0;
  /** a barricade fell this round (Edmund's list of names) */ barricadeFell = false;
  /** spawns are out and ≤2 remain: ranged stragglers close in */ fewLeft = false;
  lastHitRevealed = false; lastHitBackstab = false;
  roundPerfectKills = 0; roundPerfectBonusValor = 0;
  private perfectStates = new Map<string, PerfectState>();
  private heroTechniques = new HeroTechniques();
  /** Scoped to the synchronous kill payout so existing addValor overrides retain their scaling. */
  private killValorReward?: RewardOwner & { perfect: boolean };
  hordeLessons?: HordeLessons;
  hordeFieldPerks?: import('./horde-field-perks').HordeFieldPerks;
  noteHordeLesson(id: HordeLessonId) { this.emit({ t: 'message', text: HORDE_LESSONS[id].name, kind: 'info' }); }
  /** consecutive rounds without a barricade falling (Aseel's trial) */ holdStreak = 0;
  stats = { contractsCompleted: 0, setPieces: [] as string[], selfDamage: 0, secrets: [] as string[], duoStrikes: 0, companionDamage: 0, companionDamageTaken: 0, companionKills: 0, revealedKills: 0, backstabs: 0, bestHoldStreak: 0, lampsLit: 0, repairs: 0, bestCombo: 0, kills: 0, headshots: 0, perfectParries: 0, perfectKills: 0, perfectBonusValor: 0, finishers: 0, damageDealt: 0, damageTaken: 0, shots: 0, shotsHit: 0, roundsSurvived: 0, valorEarned: 0, meterTimeInTier: [0, 0, 0, 0], gunKills: 0, magicKills: 0, meleeKills: 0, extracted: false, temperedExtracted: [] as string[], loot: [] as string[] };
  cmd: PlayerCommand = emptyCommand();
  humanCmd: PlayerCommand = emptyCommand();
  /** interactable currently prompted (for HUD & pad A resolution) */
  promptId: string | null = null; promptText = ''; promptCost = 0; promptHold = false;
  private tmpIds: number[] = [];
  /** §26.6 Font Tier III relight channel */
  fontChannel: { t: number; dur: number; cost: number; apply: () => void; buyer?: Player; owner?: RewardOwner } | null = null;
  /** Shadow-Chain Binder tether on the player (silences casts; escape by moving toward the binder) */
  tether: { e: Entity; t: number; d0: number } | null = null;
  /** §8.3 Library faction split for the current round */
  factionBudget: Record<Faction, number> = { orc: 0, servant: 0 }; factionSpawned: Record<Faction, number> = { orc: 0, servant: 0 };
  /** §26.13 Masked Eight: the sky-machine crash at 50% shared HP and the fire front it starts */
  recordCd: Record<string, number> = {};
  crashDone = false; fireFront: { x: number; z: number; dx: number; dz: number; t: number; next: number; width: number } | null = null;

  /** §17.2 Library Map Secrets (per run) */
  secret = newSecretState();
  /** §6 recruitment set piece (Aseel's Last Stand) */ setPiece = newSetPiece();
  /** §16 Omens in force (effect sizes) and the Lamp-failing stash */
  omen = omenEffects([]); lampsStash: LampId[] | null = null; hardcoreLost = 0;
  /** §7 AI companions and Duo Strike bookkeeping */
  companions: Companion[] = []; duoCd = 0; duoMark: { e: Entity; t: number; by: number } | null = null;
  /** Last direct hit; active burns retain their separate Actor.burnOwner. */
  damageOwners = new Map<Entity, RewardOwner>();
  silverEarned: Partial<Record<HeroId, number>> = {};
  readonly battleTally = new BattleTally();
  practiceForms = false;
  readonly hordeKills: HordeKillBreakdown = {};
  hordeReceipt?: Pick<HordeRunReceipt, 'startWave' | 'finishWave' | 'earnValor'>;
  extractionBonusPreview?: () => { xp: number; silver: number };
  extractionMilestoneClaimed?: (round: HordeExtractionRound) => boolean;
  extractionMilestone?: HordeExtractionMilestone;
  onExtractionChoice?: (choice: HordeExtractionChoice) => void;
  onFullLootChoice?: (choice: HordeLootChoice) => void;
  resolveFullLoot?: (item: Item, owner: RewardOwner, action: HordeLootAction) => boolean;
  onHordeCombat?: (owner: RewardOwner, counters: Partial<HordeCombatCounters>) => void;
  onHordeValor?: (amount: number, owner?: RewardOwner) => void;
  onHordeKill?: (owner: RewardOwner, id: HordeEnemyId, credit: HordeKillCredit) => void;
  onSilverDrop?: (hero: HeroId, amount: number, companion: number, profileId?: string | null) => void;
  /** A captured human recipient can bank drops even after disconnect/slot reuse. */
  onLootDrop?: (item: Item, companion: number, profileId?: string | null) => boolean;
  /** All permanent loot, including direct chest/floor bankLoot calls. */
  onInventoryPickup?: (item: Item, owner: RewardOwner, source?: 'purchase') => import('./types').InventoryPickupResult;
  onWeaponPickup?: import('./meta/carried-weapons').WeaponPickupGuard;
  onWeaponStateChanged?: (player?: Player) => void;
  onHealingCast?: (player: Player) => number | undefined;
  canReceiveWeapon?: (player: Player) => boolean;
  private readonly weaponStates = new WeakMap<Player, unknown[]>();
  private checkWeapons(player: Player) {
    // Keep separate snapshots so one player's shot never rewrites a guest's
    // profile. Compare scalar state directly, without joining strings at 60 Hz.
    let fields = this.weaponStates.get(player);
    if (!fields) { fields = []; this.weaponStates.set(player, fields); }
    let i = 0, changed = false;
    const check = (next: unknown) => {
      if (fields![i] !== next) { fields![i] = next; changed = true; }
      i++;
    };
    for (const spoil of player.spoils) {
      check(!!spoil);
      if (!spoil) continue;
      const gun = spoil.gun;
      check(spoil.inventoryUid); check(spoil.tier); check(spoil.durability);
      check(gun?.mag); check(gun?.reserve); check(gun?.lastShot);
      check(!!gun?.reloadT); check(gun?.reloadDur); check(gun?.reloadEmpty);
      check(gun?.magIn); check(gun?.activeTried);
    }
    if (i !== fields.length) { fields.length = i; changed = true; }
    if (changed) this.onWeaponStateChanged?.(player);
  }
  primaryProfileId?: string;
  onRunEnd?: (reason: NonNullable<Sim['outcome']>) => void;
  private coinRng: Rng;
  /** Raise Their Lights: the disclosed line (map secrets on it are revealed) */ revealLine: { x: number; z: number; yaw: number; t: number } | null = null;
  constructor(o: SimOptions) {
    this.opts = { seed: 1234, heroLevel: 1, healingXp: 0, noHordeFirearms: false, skills: [], rank: 1, demo: true, difficulty: 'warden', startRound: 1, godMode: false, startValor: 500, companions: [], duoStrikes: false, omens: [], secretsDone: [], pilgrimage: '', setPiece: '', ...o, combatLoadout: sanitizeCombatLoadout(o.hero, o.combatLoadout), heroAttributes: { hp: 0, magic: 0, damage: 0, speed: 0, ...(o.heroAttributes ?? {}) }, persistentBonus: { ...NO_MODS(), ...(o.persistentBonus ?? {}) } };
    this.setPiece = newSetPiece(this.opts.setPiece);
    this.rng = new Rng(this.opts.seed); this.lootRng = new Rng((this.opts.seed ^ 0x5eed) >>> 0);
    this.coinRng = new Rng((this.opts.seed ^ 0xc01a) >>> 0);
    this.arena = this.opts.arena ?? buildArena(); this.flow = new FlowField(this.arena.grid);
    this.interactables = [...this.arena.interactables, ...makeDoorInteractables(this.arena)];
    this.player = makePlayer(this, this.opts.hero);
    this.omen = omenEffects(this.opts.omens);
    spawnCompanions(this, this.opts.companions.filter(c => c.hero !== this.opts.hero));
    this.valor = this.opts.startValor;
    this.round = this.opts.startRound - 1;
    this.phaseT = 6;
  }

  emit(e: SimEvent) { this.events.push(e); if (this.events.length > 2000) this.events.splice(0, 1000); }
  drain(): SimEvent[] { const e = this.events; this.events = []; return e; }
  /** Identity defaults keep Campaign and legacy simulations unchanged. */
  incomingDamageMultiplier() { return 1; }
  outgoingDamageMultiplier() { return 1; }
  enemyRewardMultiplier() { return 1; }
  get personalValor() { return false; }
  private readonly valorBalances = new Map<string, number>();
  valorPool(owner?: RewardOwner) {
    return this.personalValor && owner && owner.companion >= 0
      ? owner.valorPool ?? (owner.profileId ? `player:${owner.profileId}` : `ai:${owner.companion}`)
      : 'primary';
  }
  valorFor(owner?: RewardOwner) { const key = this.valorPool(owner); return key === 'primary' ? this.valor : this.valorBalances.get(key) ?? 0; }
  refundValor(amount: number, owner?: RewardOwner) {
    const balance = this.valorFor(owner), key = this.valorPool(owner);
    if (key === 'primary') this.valor += amount;
    else this.valorBalances.set(key, balance + amount);
  }
  ownerForPlayer(player = this.player) {
    const companion = this.companions.find(c => c.e === player.e);
    return companion ? this.rewardOwner(companion.hero, companion.slot, companion.rewardProfile ?? null) : this.rewardOwner(player.hero, -1, this.primaryProfileId);
  }
  protected teamValorOwners(): RewardOwner[] {
    return [this.rewardOwner(), ...this.companions.filter(c => !c.spectator && c.state === 'active').map(c => this.rewardOwner(c.hero, c.slot, c.rewardProfile ?? null))];
  }
  awardTeamValor(amount: number, x: number, z: number) { this.addValor(amount, x, z, 'team'); }
  legacyLibraryObjectives() { return true; }
  towerPrompt(_it: import('./map').Interactable, _buyer?: Player): { id: string; text: string; cost: number; hold: boolean; run(): void } | null { return null; }
  get playerTf() { return this.world.get(this.player.e, 'tf')!; }
  get playerActor() { return this.world.get(this.player.e, 'actor')!; }
  get zones() { return this.arena.zones ?? ZONES; }
  zoneIndex(id: string) { return this.zones.findIndex(z => z.id === id); }
  /** Apply persistent attribute upgrades to the live hero without resetting current health. */
  refreshHeroAttributes() {
    const a = this.playerActor;
    const { maxHp, moveSpeedMul, focusMax, radianceMax } = resolveCombatStats(this.player.hero, this.opts,
      this.opts.startRound <= 1 ? 1.25 : 1, this.player.lamps.includes('ward') ? 1.6 : 1);
    const ratio = a.maxHp > 0 ? a.hp / a.maxHp : 1;
    a.maxHp = maxHp;
    a.hp = Math.min(a.maxHp, Math.max(1, a.maxHp * ratio));
    this.player.speedMul = moveSpeedMul;
    this.player.focusMax = focusMax;
    this.player.radianceMax = radianceMax;
    this.player.focus = Math.min(this.player.focusMax, this.player.focus);
    this.player.radiance = Math.min(this.player.radianceMax, this.player.radiance);
  }
  zoneOpen(zi: number) { const id = this.zones[zi]?.id; if (!id) return false; return id === (this.arena.startZone ?? START_ZONE) || this.arena.doors.some(d => d.open && d.zones[1] === id); }
  /** enemies may spawn/path here (open and not a sanctum) */
  zoneHostile(zi: number) { return this.zoneOpen(zi) && !this.zones[zi]?.sanctum; }

  addValor(n: number, x: number, z: number, reason = '', owner?: RewardOwner) {
    if (n === 0) return;
    const reward = owner ? { ...owner, perfect: false } : this.killValorReward;
    const playerOwned = !reward || (reward.companion < 0 && reward.hero === this.player.hero);
    const companion = reward && !playerOwned ? this.companionForOwner(reward) : undefined;
    const caster = playerOwned ? this.player : companion?.human ? companion.nativeCaster : undefined;
    // Wayward Consumed suppresses gains earned by that player.
    if (n > 0 && caster?.consumed) return;
    const mods = playerOwned ? this.opts.persistentBonus : companion?.human ? companion.combatOptions?.persistentBonus : undefined;
    let mult = 1;
    if (n > 0) {
      mult = mods?.valorMul ?? 1;
      if (caster?.lamps.includes('eastern')) mult += 0.1;
      if (caster) mult += caster.showman * 0.01;
    }
    const normal = Math.round(n * mult), bonus = reward?.perfect && normal > 0 ? Math.round(normal * PERFECT_KILL_BONUS) : 0;
    const v = normal + bonus;
    if (this.personalValor && reason === 'team' && v > 0) {
      const owners = this.teamValorOwners();
      const share = Math.floor(v / owners.length), extra = v % owners.length;
      const offset = this.teamValorRemainder % owners.length;
      owners.forEach((recipient, i) => {
        const amount = share + Number((i + owners.length - offset) % owners.length < extra);
        this.refundValor(amount, recipient);
        if (amount) this.onHordeValor?.(amount, recipient);
      });
      this.teamValorRemainder += extra;
    } else this.refundValor(v, reward);
    if (v > 0) {
      this.totalValor += v; this.stats.valorEarned += v;
      if (this.phase === 'combat') this.roundValor += v;
      this.hordeReceipt?.earnValor(this.round, v);
      if (!this.personalValor || reason !== 'team') this.onHordeValor?.(v, reward);
    }
    if (bonus && reward) { this.stats.perfectBonusValor += bonus; if (this.phase === 'combat') this.roundPerfectBonusValor += bonus; this.perfectState(reward.hero, reward.companion).perfectBonusValor += bonus; }
    this.emit({ t: 'valor', amount: v, x, z, ...(reason === 'parry' || reason === 'guard' || reason === 'weak' ? { reason } : {}) });
  }
  awardCombatValor(entity: Entity, skill: keyof typeof COMBAT_VALOR, companion = -1, owner?: RewardOwner) {
    if (this.arena.campaignCell || this.phase !== 'combat') return;
    const en = this.world.get(entity, 'enemy'), tf = this.world.get(entity, 'tf');
    if (!en || !tf || en.state === 'dead') return;
    const { flag, amount } = COMBAT_VALOR[skill];
    if ((en.valorAwards ?? 0) & flag) return;
    en.valorAwards = (en.valorAwards ?? 0) | flag;
    this.addValor(amount, tf.x, tf.z, skill, owner ?? (companion >= 0 ? this.rewardOwner(undefined, companion) : undefined));
  }
  private teamValorRemainder = 0;
  spend(cost: number, owner?: RewardOwner) {
    if (this.valorFor(owner) < cost) { this.emit({ t: 'denied', reason: 'Not enough Valor' }); return false; }
    this.refundValor(-cost, owner); return true;
  }

  // ---------------------------------------------------------------- step
  step(dt: number, cmd?: PlayerCommand, humanCmd?: PlayerCommand) {
    const sdt = this.beginStep(dt, cmd, humanCmd);
    if (!sdt) return;
    this.stepDirector(sdt);
    if (!this.directorOwnsControl()) this.stepLocal(sdt);
    this.finishStep();
  }

  protected beginStep(dt: number, cmd?: PlayerCommand, humanCmd?: PlayerCommand) {
    if (this.charcoalT > 0) this.charcoalT -= dt;
    if (this.omen.lampOffSecs) this.stepLampFailing();
    if (cmd) this.cmd = cmd;
    if (humanCmd) this.humanCmd = humanCmd;
    if (this.phase === 'over') return 0;
    // Reserve global hitstop for authored events. Normal strikes pause their participants.
    if (!this.impactPauseEnabled) this.hitstop = 0;
    if (this.hitstop > 0) { this.hitstop = Math.max(0, this.hitstop - dt); return 0; }
    const sdt = dt * this.timeScale * (this.radialSlow && this.opts.difficulty !== 'legend' ? 0.3 : 1); // weapon radial slows time to 30% (off on Legend)
    if (this.player.slowmo > 0) { this.player.slowmo -= dt; this.timeScale = this.player.slowmo > 0 ? 0.5 : 1; }
    this.time += sdt; if (this.comboT > 0) { this.comboT -= sdt; if (this.comboT <= 0) this.combo = 0; }
    for (const e of this.world.query('tf')) { const t = this.world.get(e, 'tf')!; t.px = t.x; t.py = t.y; t.pz = t.z; }
    return sdt;
  }

  inheritActorResidence(_target: Entity, _source: Entity) {}
  inLocalPlay(_e: Entity) { return true; }
  onStairs(_e: Entity) { return !!this.arena.hordeStair; }
  get primaryInPlay() { return this.inLocalPlay(this.player.e); }
  navigationTarget(): { x: number; z: number } { return this.playerTf; }
  preferredEnemyTarget(_e: Entity): Entity | undefined { return undefined; }
  enemyTravelTarget(_e: Entity): { x: number; z: number } | undefined { return undefined; }
  companionTravelTarget(_companion: Companion): { x: number; z: number } | undefined { return undefined; }

  protected stepLocal(sdt: number) {
    this.updateFlow(sdt);
    this.rebuildHash();
    if (this.primaryInPlay) stepPlayer(this, sdt, this.cmd);
    if (this.companions.length || this.cmd.companionOrder) stepCompanions(this, sdt, this.cmd, this.humanCmd);
    if (this.revealLine && (this.revealLine.t -= sdt) <= 0) this.revealLine = null;
    stepEnemies(this, sdt);
    stepProjectiles(this, sdt);
    this.stepHazards(sdt);
    if (this.primaryInPlay) {
      this.stepTether(sdt);
      if (this.fontChannel && !this.fontChannel.buyer || this.fontChannel?.buyer === this.player) {
        if (this.player.state !== 'font') this.cancelFontChannel(this.player.state === 'down' || this.player.state === 'dead' ? 'downed' : 'released');
      }
    }
    this.stepFireFront(sdt); if (this.legacyLibraryObjectives()) { stepSecret(this, sdt); stepSetPiece(this, sdt); }
    this.stepPickups(sdt);
    this.stepStatus(sdt);
    if (this.phase !== 'over') {
      if (this.primaryInPlay && this.player.state !== 'dead' && this.player.state !== 'down') {
        regenerateArcanaHealth(this.playerActor, this.opts.heroAttributes.magic, sdt);
      }
      for (const companion of this.companions) {
        if (!this.inLocalPlay(companion.e) || companion.spectator || companion.state !== 'active') continue;
        const arcana = companion.combatOptions?.heroAttributes.magic ?? companion.arcana ?? 0;
        regenerateArcanaHealth(compActor(this, companion), arcana, sdt);
      }
    }
    if (this.primaryInPlay || this.personalValor) stepInteract(this, sdt, this.cmd, this.primaryInPlay ? this.player : null);
    if (this.personalValor) for (const c of this.companions) {
      if (c.human && c.nativeCaster && c.state === 'active' && this.inLocalPlay(c.e)) stepInteract(this, sdt, this.humanCmd, c.nativeCaster);
    }
  }

  protected finishStep() {
    if (this.onWeaponStateChanged) {
      // Save real ammo/condition/tempering changes, not per-frame cooldown/heat
      // decay. Full snapshots are taken by the callback and every end path.
      this.checkWeapons(this.player);
      for (const c of this.companions) if (c.nativeCaster) this.checkWeapons(c.nativeCaster);
    }
    this.world.flush();
  }

  /** An authored director may take ownership during this very tick. */
  protected directorOwnsControl() { return false; }

  rebuildHash() {
    this.hash.clear();
    for (const e of this.world.query('enemy')) { const t = this.world.get(e, 'tf')!; this.hash.insert(e, t.x, t.z); }
  }
  isLibraryFactionSplit() { return true; } // the Library is the only M1 arena; both factions every round
  /** Campaign concealment overrides perception, never damage/collision. */
  isConcealed(_x: number, _z: number) { return false; }
  enemiesNear(x: number, z: number, r: number): Entity[] {
    const out = this.hash.query(x, z, r, this.tmpIds); const res: Entity[] = [];
    for (const e of out) { const t = this.world.get(e, 'tf'); const a = this.world.get(e, 'actor'); if (!t || !a || a.dead) continue; if (dist2(t.x, t.z, x, z) <= (r + a.radius) * (r + a.radius)) res.push(e); }
    return res;
  }
  /** HUD (v0.8): enemies left this round = not yet spawned + alive, i.e. the round's total minus kills */
  enemiesLeft(): number { return this.phase === 'combat' ? Math.max(0, this.toSpawn - this.spawned) + this.aliveEnemies().length : 0; }
  aliveEnemies(): Entity[] { return this.world.query('enemy').filter(e => !this.world.get(e, 'actor')!.dead); }

  updateFlow(dt: number) {
    // A zero timer on entry means a door, gate or other topology change.
    // Reaching the periodic deadline alone doesn't change a stationary field.
    const invalidated = this.flowTimer <= 0;
    this.flowTimer -= dt;
    const t = this.navigationTarget(), c = this.arena.grid.cellAt(t.x, t.z);
    if (this.flowTimer <= 0 || (c !== this.flowCell && this.flowTimer < 0.15)) {
      if (invalidated || c !== this.flowCell) {
        this.flow.build(t.x, t.z);
        this.flowCell = c;
      }
      this.flowTimer = 0.25;
    }
  }

  // ---------------------------------------------------------------- director (§8.3)
  activeThresholds(): number[] {
    const out: number[] = []; this.arena.thresholds.forEach((th, i) => { if (this.zoneHostile(this.zoneIndex(th.zone))) out.push(i); }); return out;
  }
  startRound() {
    this.roundPerfectKills = this.roundPerfectBonusValor = 0;
    this.round++; this.phase = 'combat'; this.killsRound = 0; this.roundMeleeKills = 0; this.roundGunKills = 0; this.roundMagicKills = 0; this.roundFinishers = 0; this.roundPerfectParries = 0; this.roundValor = 0; this.spawned = 0; this.repairValorRound = 0; this.extractOpen = false;
    const r = this.round; this.special = isBossRound(r) ? 'masked_eight' : isSpecialRound(r) ? 'hound_night' : null;
    this.hordeReceipt?.startWave(r);
    this.stagedMasks = this.special === 'masked_eight' && r > 10 && !this.arena.campaignCell && !this.opts.omens.includes('all_eight')
      ? { pair: 0, masksSpawned: 0, reinforcing: false } : null;
    const reinforcements = this.stagedMasks ? maskReinforcements(r) : Math.floor(totalEnemies(r) * (r <= 10 ? 0.2 : 0.4));
    this.toSpawn = this.special === 'hound_night' ? 24 + r : this.special === 'masked_eight' ? 8 + reinforcements : totalEnemies(r); // endless: no final round
    if (this.companions.length) this.toSpawn = Math.round(this.toSpawn * enemyCountMul(this.companions.length)); // §7: +10% enemies per companion
    this.spawnTimer = 1.5;
    // §8.3 faction split: ~50/50 with the lead alternating each wave (special rounds are their own host)
    const lead = leadFaction(r); const other: Faction = lead === 'orc' ? 'servant' : 'orc'; const pool = this.toSpawn - (this.special === 'masked_eight' ? 8 : 0);
    this.factionBudget = { orc: 0, servant: 0 }; this.factionBudget[lead] = Math.round(pool * FACTION_LEAD_SHARE); this.factionBudget[other] = pool - this.factionBudget[lead];
    if (this.omen.orcMul > 1 && !this.special) { const add = Math.round(this.factionBudget.orc * (this.omen.orcMul - 1)); this.factionBudget.orc += add; this.toSpawn += add; } // Endless Brethren
    this.factionSpawned = { orc: 0, servant: 0 }; this.crashDone = false; this.fireFront = null;
    if (!this.special && this.isLibraryFactionSplit()) this.emit({ t: 'message', text: `Round ${r}: ${FACTIONS[lead].name} lead${lead === 'servant' ? ', answering ' + FACTIONS.servant.answers : ''}`, kind: 'info' });
    this.setSanctum(false);
    if (this.special === 'masked_eight') { this.bossAlive = 8; this.bossMax = 8 * this.spawnHealth('masked_eight', r); if (bossTier(r) > 1) this.emit({ t: 'message', text: `The Masked Eight return (${ordinal(bossTier(r))} time)`, kind: 'big' }); this.bossTotal = this.bossMax; }
    if (this.stagedMasks) this.announceMaskPair(0);
    companionsRoundStart(this); if (this.legacyLibraryObjectives()) { secretRoundStart(this); setPieceRoundStart(this); }
    this.emit({ t: 'roundStart', round: r, special: this.special });
    this.emit({ t: 'bark', trigger: this.special ? `round_${this.special}` : 'round_start' });
  }
  endRound() {
    const combatValor = this.roundValor; const t = this.playerTf; const beforeBonus = this.totalValor; this.awardTeamValor(100 * this.round, t.x, t.z); const bonus = this.totalValor - beforeBonus;
    this.lastRoundSummary = { round: this.round, kills: this.killsRound, meleeKills: this.roundMeleeKills, gunKills: this.roundGunKills, magicKills: this.roundMagicKills, finishers: this.roundFinishers, perfectParries: this.roundPerfectParries, perfectKills: this.roundPerfectKills, perfectBonusValor: this.roundPerfectBonusValor, valor: combatValor, bonus, points: combatValor + bonus };
    this.stats.roundsSurvived = this.round;
    this.hordeReceipt?.finishWave(this.round);
    { const a = this.playerActor; if (!this.opts.godMode && a.hp > 0) a.hp = Math.min(a.maxHp, a.hp + a.maxHp * (this.round < 10 ? 0.3 : 0.15)); } // a breath between rounds [TUNING]
    companionsRoundEnd(this, this.round < 10 ? 0.3 : 0.15); if (this.legacyLibraryObjectives()) { secretRoundEnd(this); setPieceRoundEnd(this); }
    this.emit({ t: 'roundEnd', round: this.round, bonus });
    if (this.player.hero === 'edmund' && !this.barricadeFell) this.player.names = Math.min(15, this.player.names + 1);
    this.holdStreak = this.barricadeFell ? 0 : this.holdStreak + 1; this.stats.bestHoldStreak = Math.max(this.stats.bestHoldStreak, this.holdStreak); this.barricadeFell = false; this.stats.lampsLit = this.player.lamps.length;
    if (this.round % 5 === 0) { const it = dropFor(this.lootRng, 'chest', itemLevel(this.round, this.opts.difficulty), this.opts.rank, this.player.hero); if (it) this.bankLoot(it); } // round-clear chest
    this.tokens.melee.clear(); this.tokens.ranged.clear();
    this.phase = 'intermission'; this.phaseT = INTERMISSION; this.setSanctum(true);
    if (isBossRound(this.round) || isSpecialRound(this.round)) { this.extractOpen = true; this.emit({ t: 'message', text: 'The Bronze Doors stand open: bonus on base XP and Silver', kind: 'big' }); }
    if (this.special === 'hound_night') this.awardTeamValor(500, t.x, t.z);
  }
  /** The Lamp Is Failing: for the last N s of every minute your Lamps go dark (their perks are off) */
  stepLampFailing() {
    const off = this.phase !== 'over' && this.time % 60 >= 60 - this.omen.lampOffSecs; const p = this.player;
    if (off && !this.lampsStash) { if (!p.lamps.length) return; this.lampsStash = p.lamps; p.lamps = []; this.emit({ t: 'message', text: 'The Lamp is failing: your Lamps go dark', kind: 'warn' }); }
    else if (!off && this.lampsStash) { p.lamps = [...this.lampsStash, ...p.lamps.filter(l => !this.lampsStash!.includes(l))]; this.lampsStash = null; this.emit({ t: 'message', text: 'The Lamps catch again', kind: 'info' }); }
  }
  finish(reason: 'dead' | 'extracted' | 'demoComplete' | 'abandoned') {
    if (this.outcome) return;
    if (reason === 'dead' && this.omen.hardcore && this.pack.length && !this.onInventoryPickup) { this.hardcoreLost = this.pack.length; this.pack = []; this.emit({ t: 'message', text: `Hardcore Pilgrim: ${this.hardcoreLost} item${this.hardcoreLost > 1 ? 's' : ''} in the Pack lost`, kind: 'warn' }); }
    if (this.lampsStash) { this.player.lamps = [...this.lampsStash, ...this.player.lamps]; this.lampsStash = null; } this.outcome = reason; this.phase = 'over'; this.stats.extracted = reason !== 'dead' && reason !== 'abandoned';
    if (this.stats.extracted) for (const s of this.player.spoils) if (s && s.tier > 0) this.stats.temperedExtracted.push(s.def.id);
    this.emit({ t: 'runOver', reason });
    this.onRunEnd?.(reason);
  }
  skipIntermission() { if (this.phase === 'intermission') this.phaseT = Math.min(this.phaseT, 0.01); }

  stepDirector(dt: number) {
    if (this.phase === 'intermission') { this.phaseT -= dt; if (this.phaseT <= 0) this.startRound(); return; }
    if (this.phase !== 'combat') return;
    const r = this.round, host = this.aliveEnemies(), alive = host.length; this.fewLeft = this.spawned >= this.toSpawn && alive <= 2;
    if (this.stagedMasks) { this.stepStagedMasks(dt, this.stagedMasks, host); return; }
    if (this.spawned < this.toSpawn) {
      this.spawnTimer -= dt;
      // The first Masked Eight encounter caps active masks at four.
      const eightWait = this.special === 'masked_eight' && r <= 10 && this.spawned < 8 && this.aliveEnemies().filter(q => this.world.get(q, 'enemy')!.def.id === 'masked_eight').length >= 4;
      if (this.spawnTimer <= 0 && alive < maxAlive(r) && !eightWait) {
        this.spawnTimer = this.special === 'hound_night' ? 0.6 : spawnInterval(r) * (alive < 4 ? 0.5 : 1);
        this.spawnFromDirector();
      }
    } else if (alive === 0) this.endRound();
    else this.herdStragglers(alive);
  }
  private announceMaskPair(pair: number) {
    const group = MASK_RETURN_PAIRS[pair];
    const names = group.masks.map(mask => MASKS[mask].name).join(' & ');
    this.emit({ t: 'message', kind: 'big', text: `Masks ${pair + 1}/${MASK_RETURN_PAIRS.length} · ${names}. ${group.advice}` });
  }
  private stepStagedMasks(dt: number, fight: StagedMaskFight, host: Entity[]) {
    this.spawnTimer -= dt;
    // Every ordinary enemy costs one threat. Masks and elites cost two.
    // Include actors on other Tower floors so leaving a fight cannot reset its pressure.
    let threat = 0;
    let livingMasks = 0;
    for (const e of host) {
      const en = this.world.get(e, 'enemy')!;
      const mask = this.trackedBosses.has(en);
      if (mask) livingMasks++;
      threat += mask || en.elite || en.def.elite ? 2 : 1;
    }
    const free = maskThreatBudget(this.companions.length) - threat;
    const group = MASK_RETURN_PAIRS[fight.pair];
    if (fight.masksSpawned < (fight.pair + 1) * group.masks.length) {
      if (this.spawnTimer <= 0 && free >= 2) {
        const index = fight.masksSpawned;
        if (this.spawnFromDirector({ mask: group.masks[index % group.masks.length], index })) fight.masksSpawned++;
        this.spawnTimer = 1.05;
      } else if (free < 2) this.herdStragglers(host.length);
      return;
    }
    if (livingMasks) { this.herdStragglers(host.length); return; }
    if (fight.pair === MASK_RETURN_PAIRS.length - 1) {
      if (!host.length) this.endRound(); else this.herdStragglers(host.length);
      return;
    }
    const reinforcementQuota = Math.floor((this.toSpawn - 8) * (fight.pair + 1) / (MASK_RETURN_PAIRS.length - 1));
    if (this.spawned - fight.masksSpawned < reinforcementQuota) {
      if (!fight.reinforcing) {
        fight.reinforcing = true; this.spawnTimer = 1.5;
        this.emit({ t: 'message', kind: 'warn', text: 'The masks fall back · reinforcements approach.' });
      } else if (this.spawnTimer <= 0 && free >= 2) {
        this.spawnFromDirector(null);
        this.spawnTimer = Math.max(.6, spawnInterval(this.round));
      } else if (free < 2) this.herdStragglers(host.length);
      return;
    }
    if (host.length) { this.herdStragglers(host.length); return; }
    fight.pair++; fight.reinforcing = false; this.spawnTimer = 2.1;
    this.announceMaskPair(fight.pair);
  }
  /** anti-soft-lock (bot playtest found enemies wedged far from the player): once the round's spawns are out, if a few
   *  stragglers go 45 s without anyone dying they are walked back in through the threshold nearest the player. */
  private stragglerKills = -1; private stragglerT = 0; herds = 0;
  herdStragglers(alive: number) {
    if (this.kills !== this.stragglerKills) { this.stragglerKills = this.kills; this.stragglerT = this.time; this.herds = 0; return; }
    // a big host only counts as stuck when most of it sits where no path reaches (e.g. hounds wedged in a doorway cell)
    const wedged = alive > 12 ? this.aliveEnemies().filter(e => { const tf = this.world.get(e, 'tf')!; return !isFinite(this.flow.distAt(tf.x, tf.z)); }).length : 0;
    if ((alive > 12 && wedged * 2 < alive) || this.time - this.stragglerT < 45) return; this.herds++;
    this.stragglerT = this.time; const pt = this.playerTf; const act = this.activeThresholds(); if (!act.length) return;
    // nearest by path: a spawn alcove that is close as the crow flies can be a dead end on the far side of a wall
    const byPath = (i: number) => { const [sx, sz] = this.arena.thresholds[i].spawn; const f = this.flow.distAt(sx, sz); return isFinite(f) ? f : 1e6 + dist2(sx, sz, pt.x, pt.z); };
    const near = act.map(i => ({ i, d: byPath(i) })).sort((a, b) => a.d - b.d)[0].i;
    let moved = 0;
    for (const e of this.aliveEnemies()) { const en = this.world.get(e, 'enemy')!; const tf = this.world.get(e, 'tf')!; if (en.def.id === 'masked_eight' && !this.stagedMasks) continue;
      // skip only enemies that are genuinely engaging: close by path (not just as the crow flies) and, after a second herd, none
      const fd = this.flow.distAt(tf.x, tf.z); if (isFinite(fd) && fd < 6 && this.herds < 2) continue; const [sx, sz] = this.arena.thresholds[near].spawn;
      tf.x = tf.px = sx + this.rng.range(-0.6, 0.6); tf.z = tf.pz = sz + this.rng.range(-0.6, 0.6); en.threshold = near; en.state = 'emerge'; en.t = 0.6; moved++; }
    if (moved) this.emit({ t: 'message', text: 'The last of them come hunting', kind: 'warn' });
  }
  protected directorComposition(round: number, faction: Faction) { return compositionFor(round, faction); }
  protected directorSpecialist(_round: number, _faction: Faction): HordeSpecialistId | undefined { return undefined; }
  protected directorSpawnPosition(x: number, z: number, threshold: number, _radius: number): { x: number; z: number; threshold: number } | undefined { return { x, z, threshold }; }

  spawnFromDirector(pairSpawn?: { mask: MaskId; index: number } | null) {
    const r = this.round; let id: EnemyId, specialist: HordeSpecialistId | undefined, spawnFaction: Faction | undefined;
    const maskSpawn = pairSpawn === undefined && this.special === 'masked_eight' && this.spawned < 8
      ? { mask: (Object.keys(MASKS) as MaskId[])[this.spawned], index: this.spawned } : pairSpawn;
    if (this.special === 'hound_night') id = 'gray_hound';
    else if (maskSpawn) id = 'masked_eight';
    else {
      const fac = spawnFaction = this.pickFaction(); this.factionSpawned[fac]++;
      if (!this.special) specialist = this.directorSpecialist(r, fac);
      if (specialist) id = HORDE_SPECIALISTS[specialist].base;
      else {
        const comp = this.directorComposition(r, fac); const total = comp.reduce((s, c) => s + c[1], 0); let p = this.rng.next() * total; id = comp[0][0];
        for (const [cid, w] of comp) { p -= w; if (p <= 0) { id = cid; break; } }
        if (this.omen.masks && fac === 'servant' && r < 7 && id !== 'masked_servant' && this.rng.chance(0.12)) id = 'masked_servant'; // Masks in the Stacks
      }
    }
    let elite = false; const lastElite = this.lastEliteSpawn;
    if (!specialist && id !== 'masked_eight' && id !== 'gray_hound' && this.rng.chance(eliteChance(r)) && this.time - this.lastEliteSpawn > 6) { elite = true; this.lastEliteSpawn = this.time; if (this.opts.persistentBonus.uniques.includes('caiaphas') && this.aliveEnemies().some(q => this.world.get(q, 'enemy')!.elite)) elite = false; } // Caiaphas sequencing
    // masked servants & Masked Eight appear behind the player (flankers)
    const act = this.activeThresholds(); const pt = this.navigationTarget();
    let th = -1, sx = pt.x, sz = pt.z;
    const bossZi = this.zoneIndex(this.arena.bossZone ?? BOSS_ZONE);
    if (id === 'masked_eight' && this.zoneOpen(bossZi)) { // the Open Stacks are the boss arena (§26.13): pincer from both ends of the hall
      const z = this.zones[bossZi].rect, index = maskSpawn!.index; const side = index % 2; sx = side ? z[2] - 2 : z[0] + 2; sz = z[1] + 3 + ((index >> 1) / 4) * (z[3] - z[1] - 6);
    } else if (!specialist && (id === 'masked_servant' || id === 'masked_eight')) {
      const p = this.findFlankSpawn(pt); if (p) { sx = p[0]; sz = p[1]; }
      else if (act.length) { th = this.rng.pick(act); [sx, sz] = this.arena.thresholds[th].spawn; }
    } else if (act.length) {
      // prefer thresholds nearer the player (CoD-style), weighted
      const fac = ENEMIES[id].faction; const pref = act.filter(i => { const f = this.arena.thresholds[i].faction; return f === 'any' || f === fac; });
      const scored = (pref.length ? pref : act).map(i => { const s = this.arena.thresholds[i].spawn; return { i, d: Math.sqrt(dist2(s[0], s[1], pt.x, pt.z)) }; }).sort((a, b) => a.d - b.d);
      const pick = scored[Math.min(scored.length - 1, Math.floor(Math.pow(this.rng.next(), 1.8) * scored.length))];
      th = pick.i; [sx, sz] = this.arena.thresholds[th].spawn; sx += this.rng.range(-0.4, 0.4); sz += this.rng.range(-0.4, 0.4);
    }
    const radius = (specialist ? specialistDefinition(specialist).radius : ENEMIES[id].radius) * (elite ? 1.15 : 1);
    const position = this.directorSpawnPosition(sx, sz, th, radius);
    if (!position) {
      if (spawnFaction) this.factionSpawned[spawnFaction]--;
      this.lastEliteSpawn = lastElite;
      return false;
    }
    this.spawnEnemy(id, position.x, position.z, { elite, mask: maskSpawn?.mask, threshold: position.threshold, specialist });
    this.spawned++;
    return true;
  }
  pickFaction(): Faction {
    const ro = this.factionBudget.orc - this.factionSpawned.orc, rs = this.factionBudget.servant - this.factionSpawned.servant;
    if (ro <= 0 && rs <= 0) return this.rng.chance(0.5) ? 'orc' : 'servant';
    return this.rng.next() * (Math.max(0, ro) + Math.max(0, rs)) < Math.max(0, ro) ? 'orc' : 'servant';
  }
  /** fodder of either host, alternating (Font relight spawns, etc.) */
  factionGrunt(i: number): EnemyId { return i % 2 === 0 ? 'orc_grunt' : 'hooded_servant'; }
  /** quiet sanctum doors (Speaking Book chamber): open in intermissions, close gently at round start and see the player out */
  setSanctum(open: boolean) {
    this.arena.doors.forEach((d, di) => {
      if (d.auto !== 'intermission' || d.open === open) return; setDoorOpen(this.arena, di, open); this.flowTimer = 0;
      const zi = this.zoneIndex(d.zones[1]); const pt = this.playerTf;
      if (!open && this.arena.grid.zoneAt(pt.x, pt.z) === zi) { // usher the player out to the far side of the door
        const r = d.rect; const cx = (r[0] + r[2]) / 2, cz = (r[1] + r[3]) / 2; const zr = this.zones[zi].rect; const zx = (zr[0] + zr[2]) / 2, zz = (zr[1] + zr[3]) / 2;
        const dx = cx - zx, dz = cz - zz; const l = Math.hypot(dx, dz) || 1; pt.x = cx + (dx / l) * 3; pt.z = cz + (dz / l) * 3; pt.px = pt.x; pt.pz = pt.z;
        this.emit({ t: 'message', text: 'The quiet doors close gently behind you', kind: 'info' });
      }
      this.emit({ t: 'door', id: d.id, name: d.name, material: d.material, open });
    });
  }
  /** for the Scouting Slip: the next special round */
  nextSpecialRound(): { round: number; name: string } | null {
    const from = this.round + 1; const max = from + 20;
    for (let r = from; r <= max; r++) { if (isBossRound(r)) return { round: r, name: 'The Masked Eight' }; if (isSpecialRound(r)) return { round: r, name: 'Hound Night' }; }
    return null;
  }
  cancelFontChannel(reason: 'released' | 'downed') {
    const ch = this.fontChannel; if (!ch) return; this.fontChannel = null; this.refundValor(ch.cost, ch.owner);
    const buyer = ch.buyer ?? this.player;
    if (buyer.state === 'font') buyer.state = 'free';
    this.emit({ t: 'message', text: reason === 'released' ? 'The relight fails: Valor refunded' : 'Downed: the relight fails, Valor refunded', kind: 'warn' });
  }
  silenced() { return !!this.tether; }
  applyTether(binder: Entity) {
    const bt = this.world.get(binder, 'tf'); if (!bt) return; const pt = this.playerTf;
    this.tether = { e: binder, t: 6, d0: Math.hypot(bt.x - pt.x, bt.z - pt.z) };
    this.emit({ t: 'message', text: 'A shadow chain binds your casting arm: move toward the binder', kind: 'warn' }); this.emit({ t: 'bark', trigger: 'tethered' });
  }
  breakTether(reason: string) { if (!this.tether) return; this.tether = null; this.emit({ t: 'message', text: reason === 'severed' ? 'Chain severed' : 'The chain breaks', kind: 'info' }); }
  stepTether(dt: number) {
    const th = this.tether; if (!th) return; const ba = this.world.get(th.e, 'actor'); const bt = this.world.get(th.e, 'tf');
    if (!ba || ba.dead || !bt) { this.breakTether('dead'); return; }
    th.t -= dt; const pt = this.playerTf; const d = Math.hypot(bt.x - pt.x, bt.z - pt.z);
    if (d < th.d0 - 3 || th.t <= 0) { this.breakTether('escaped'); return; }
    if (d > th.d0 + 0.3) { // struggling away tightens it
      const a = this.playerActor; if (!this.opts.godMode) a.hp = Math.max(1, a.hp - 6 * dt); this.player.hurtFlash = 0.1;
      const l = d || 1; pt.x += ((bt.x - pt.x) / l) * (d - th.d0) * 0.5; pt.z += ((bt.z - pt.z) / l) * (d - th.d0) * 0.5; th.d0 = Math.min(th.d0, d);
    }
  }
  /** Bead-Thrower: scatter false futures (fake hazards). They do nothing, but look like fire; a stomp clears them */
  dropBeads(x: number, z: number) {
    for (let i = 0; i < 3; i++) { const a = this.rng.range(0, Math.PI * 2), r = this.rng.range(0.5, 2.5); this.hazards.push({ kind: 'bead', fake: true, x: x + Math.sin(a) * r, z: z + Math.cos(a) * r, r: 1.6, life: 10, maxLife: 10, dps: 0, team: 1 }); }
  }
  /** Hook-Blade Elites corrupt record objects (§8.2): a desk relocates the Catalogue, others cost Valor */
  corruptRecord(rec: string, x: number, z: number) {
    if (rec.startsWith('catalogue') && this.catalogue.desk === rec) { const other = this.interactables.find(i => i.kind === 'catalogue' && i.id !== rec); if (other) this.catalogue.desk = other.id; this.catalogue.state = 'idle'; }
    const companion = this.companions.find(c => this.inLocalPlay(c.e) && c.state === 'active' && !c.spectator);
    const owner = !this.primaryInPlay && companion ? this.rewardOwner(companion.hero, companion.slot, companion.rewardProfile ?? null) : undefined;
    const loss = this.primaryInPlay || companion ? Math.min(this.valorFor(owner), 150) : 0;
    this.refundValor(-loss, owner);
    this.emit({ t: 'message', text: `A record is corrupted${loss ? ` (−${loss} Valor)` : ''}`, kind: 'warn' }); this.emit({ t: 'valor', amount: -loss, x, z });
  }
  /** §26.13: at 50% shared HP a sky-machine crashes into the stacks and the fire front starts */
  skyMachineCrash() {
    this.crashDone = true; const zi = this.zoneIndex(this.arena.bossZone ?? BOSS_ZONE); const pt = this.playerTf;
    const z = this.zoneOpen(zi) ? this.zones[zi].rect : null;
    const cx = z ? (z[0] + z[2]) / 2 : pt.x, cz = z ? z[3] - 3 : pt.z + 8; const dx = 0, dz = -1;
    this.emit({ t: 'explosion', x: cx, z: cz, r: 6, color: [1, 0.5, 0.15] }); this.hitstop = Math.max(this.hitstop, 0.15);
    this.emit({ t: 'message', text: 'A sky-machine crashes into the stacks! The grand bookshelf falls: flee the flames', kind: 'big' });
    this.emit({ t: 'bark', trigger: 'sky_machine_crash' });
    this.fireFront = { x: cx, z: cz, dx, dz, t: 0, next: 0, width: z ? z[2] - z[0] - 2 : 16 };
  }
  stepFireFront(dt: number) {
    const f = this.fireFront; if (!f) return; f.t += dt; f.next -= dt;
    if (f.next <= 0 && f.t < 14) { f.next = 1.2; const adv = f.t * 1.1; const px = -f.dz, pz = f.dx;
      for (let k = -f.width / 2; k <= f.width / 2; k += 2.5) { const x = f.x + f.dx * adv + px * k, z = f.z + f.dz * adv + pz * k; if (this.arena.grid.solidAt(x, z) <= 0) this.hazards.push({ kind: 'fire', x, z, r: 1.6, life: 7, maxLife: 7, dps: 9, team: 1 }); } }
    if (f.t > 22) this.fireFront = null;
  }
  findFlankSpawn(pt: { x: number; z: number } = this.playerTf): [number, number] | null {
    const g = this.arena.grid;
    for (let tries = 0; tries < 30; tries++) {
      const a = this.cmd.camYaw + Math.PI + this.rng.range(-1.0, 1.0); const d = this.rng.range(7, 13);
      const x = pt.x + Math.sin(a) * d, z = pt.z + Math.cos(a) * d;
      const zi = g.zoneAt(x, z); if (zi < 0 || !this.zoneHostile(zi) || g.solidAt(x, z) > 0) continue;
      if (!isFinite(this.flow.distAt(x, z))) continue;
      return [x, z];
    }
    return null;
  }
  private spawnHealth(id: EnemyId, round: number, elite = false) {
    const scale = this.opts.difficulty === 'pilgrim' ? 0.75 : this.opts.difficulty === 'vigil' ? 1.15 : this.opts.difficulty === 'legend' ? 1.3 : 1;
    const curve = id === 'masked_eight'
      ? bossHpMult(round) * bossExtra(round) * (this.stagedMasks ? MASK_RETURN_HEALTH_SCALE : 1)
      : hpMult(round);
    return Math.round(ENEMIES[id].hp * curve * (elite ? 2.2 : 1) * scale);
  }
  spawnEnemy(id: EnemyId, x: number, z: number, o: { elite?: boolean; mask?: MaskId; threshold?: number; specialist?: HordeSpecialistId } = {}): Entity {
    const def = o.specialist ? specialistDefinition(o.specialist) : ENEMIES[id];
    const r = this.round || 1; const e = this.world.create();
    const elite = !!o.elite;
    const mk = o.mask ? MASKS[o.mask] : null;
    const hp = o.specialist ? Math.max(1, Math.round(this.spawnHealth(id, r, elite) * def.hp / ENEMIES[id].hp)) : this.spawnHealth(id, r, elite);
    this.world.add(e, 'tf', { x, y: 0, z, px: x, py: 0, pz: z, yaw: 0, vx: 0, vy: 0, vz: 0 });
    this.world.add(e, 'actor', { team: 1, hp, maxHp: hp, radius: def.radius * (elite ? 1.15 : 1), height: def.height * (elite ? 1.15 : 1), flash: 0, hitstop: 0, knockX: 0, knockZ: 0, dead: false, deadT: 0, burn: 0, burnDps: 0, chill: 0, bound: 0, stun: 0, reveal: 0 });
    const inAlcove = (o.threshold ?? -1) >= 0;
    this.world.add(e, 'enemy', {
      def, hordeSpecialist: o.specialist, state: inAlcove ? 'emerge' : 'chase', t: inAlcove ? 0.6 : 0.4, token: 0, elite, mask: o.mask, threshold: o.threshold ?? -1,
      dmg: def.dmg * (id === 'masked_eight' ? (bossTier(r) <= 1 ? 0.8 : 1 + 0.1 * (bossTier(r) - 2)) : 1) * dmgMult(r) * (elite ? 1.4 : 1) * (mk?.dmgMul ?? 1) * (this.opts.difficulty === 'pilgrim' ? 0.7 : this.opts.difficulty === 'vigil' ? 1.12 : this.opts.difficulty === 'legend' ? 1.25 : 1),
      speed: def.speed * speedMult(r) * (mk?.speedMul ?? 1) * this.rng.range(0.92, 1.08), guardBroken: 0, strafeDir: this.rng.chance(0.5) ? 1 : -1, repath: 0,
      lostTarget: 0, finisherT: 0, ripostable: 0, empowered: 0, lastHitBy: '', anim: 'idle', animT: 0, knockbackT: 0, telegraphKind: 'white', spawnX: x, spawnZ: z, wanderX: x, wanderZ: z, burstLeft: 0,
    });
    if (id === 'masked_eight' && this.special === 'masked_eight') {
      this.trackedBosses.add(this.world.get(e, 'enemy')!);
      // The reserve pool covers the not-yet-spawned masks, even in the four-at-a-time first fight.
      const difference = hp - this.spawnHealth('masked_eight', r);
      this.bossMax += difference; this.bossTotal += difference;
    }
    this.emit({ t: 'spawn', e, id });
    return e;
  }

  // ---------------------------------------------------------------- damage
  /** Resolve a live hit once. Explicit null means the source had no P2 profile. */
  rewardOwner(hero?: HeroId, companion = -1, profileId?: string | null): RewardOwner {
    const caster = companion >= 0 ? this.companions.find(c => c.slot === companion) : undefined;
    const recipient = profileId !== undefined ? profileId : caster?.rewardProfile;
    return { hero: hero ?? caster?.hero ?? this.player.hero, companion,
      ...(recipient !== undefined ? { profileId: recipient } : {}),
      ...(this.personalValor && caster ? { valorPool: recipient ? `player:${recipient}` : `ai:${caster.e}` } : {}) };
  }
  private companionForOwner(owner: RewardOwner) {
    if (owner.companion < 0) return undefined;
    return this.companions.find(c => c.slot === owner.companion && c.hero === owner.hero
      && (c.rewardProfile ?? null) === (owner.profileId ?? null));
  }
  private damageOptions(owner: RewardOwner, companion = this.companionForOwner(owner)) {
    if (owner.companion < 0 && owner.hero === this.player.hero) return this.opts;
    if (companion?.human) return companion.combatOptions;
  }
  private combatFeedbackOwner(owner: RewardOwner): import('./types').CombatFeedbackOwner | undefined {
    if (owner.companion < 0) {
      if (this.playerActor.hp > 0 && this.player.state !== 'down' && this.player.state !== 'dead') return { actor: this.player.e, seat: 'primary' };
      return;
    }
    const companion = this.companionForOwner(owner);
    if (companion?.human && !companion.spectator && companion.state === 'active' && compActor(this, companion).hp > 0) {
      return { actor: companion.e, seat: 'guest' };
    }
  }
  /** Extend burning without letting a weaker source or later direct hit steal credit.
   * Equal-strength refreshes retain the first owner until the burn expires. */
  applyBurn(e: Entity, duration: number, dps: number, owner: RewardOwner = { hero: this.player.hero, companion: -1 }, source: 'magic' | 'melee' | 'gun' = 'magic', combatSnapshot?: CombatDamageSnapshot) {
    const en = this.world.get(e, 'enemy');
    const options = this.damageOptions(owner);
    if (en && combatSnapshot) dps *= snapshotDamageMultiplier(combatSnapshot, source, en.def.faction);
    else if (en && options) dps *= combatDamageMultiplier(options, source, en.def.faction);
    const a = this.world.get(e, 'actor');
    if (!a || a.dead || a.team !== 1 || duration <= 0 || dps <= 0) return;
    const active = a.burn > 0;
    if (!active || dps > a.burnDps) { a.burnDps = dps; a.burnOwner = this.rewardOwner(owner.hero, owner.companion, owner.profileId); }
    a.burn = Math.max(active ? a.burn : 0, duration);
  }
  private applyCharcoal(damage: number, source: EnemyHit['source'], mods: Mods, companion?: Companion) {
    if (source === 'other' || !mods.uniques.includes('charcoal')) return damage;
    const state = companion ?? this;
    if ((state.charcoalT ?? 0) > 0) damage *= 1.15;
    state.charcoalHits = (state.charcoalHits ?? 0) + 1;
    if (state.charcoalHits % 10 === 0) {
      state.charcoalT = 5;
      const owner = companion ? `${HEROES[companion.hero].name}: ` : '';
      this.emit({ t: 'message', text: `${owner}Charcoal Under the Nail: a line is written (+15% damage)` });
    }
    return damage;
  }
  private addBossDamage(en: Enemy, damage: number) {
    if (!this.trackedBosses.has(en)) return;
    this.bossTotal = Math.max(0, this.bossTotal - damage);
    if (!this.crashDone && this.bossTotal <= this.bossMax * 0.5) this.skyMachineCrash();
  }
  private stagedMaskOpening(e: Entity, en: Enemy, actor: Actor, o: EnemyHit, guardBroken: boolean) {
    if (!this.stagedMasks || !this.trackedBosses.has(en)) return 1;
    const interrupt = en.state === 'windup' && ((o.source === 'melee' && o.heavy) || o.stun);
    if ((guardBroken || o.riposte || interrupt) && (this.maskOpeningReady.get(en) ?? 0) <= this.time) {
      this.maskOpeningReady.set(en, this.time + 6);
      actor.reveal = Math.max(actor.reveal, 2.5);
      if (interrupt) { en.state = 'stagger'; en.t = .65; this.releaseTokens(e); }
      this.emit({ t: 'message', kind: 'info', text: `${MASKS[en.mask ?? 'hare'].name} mask exposed · strike now!` });
    }
    return actor.reveal > 0 || en.guardBroken > 0 || en.ripostable > 0 ? MASK_OPEN_DAMAGE_SCALE : 1;
  }
  /** Apply damage to an enemy and report whether it killed them. */
  damageEnemy(e: Entity, dmg: number, o: EnemyHit): boolean {
    dmg *= this.outgoingDamageMultiplier();
    const a = this.world.get(e, 'actor'); const en = this.world.get(e, 'enemy'); const t = this.world.get(e, 'tf');
    if (!a || !en || !t || a.dead) return false;
    const byC = o.companion ?? -1;
    const owner = this.rewardOwner(o.hero, byC, o.profileId);
    const companion = this.companionForOwner(owner);
    const options = this.damageOptions(owner, companion);
    if (this.hordeFieldPerks && o.source === 'melee') {
      const performer = companion && !companion.human ? this.rewardOwner(companion.hero, companion.slot, null) : owner;
      dmg *= 1 + this.hordeFieldPerks.bonus(this.valorPool(performer), 'melee');
    }
    if (o.source === 'magic') dmg *= magicLevelMultiplier(o.combatSnapshot?.heroLevel ?? (byC < 0 ? this.opts.heroLevel : companion?.level ?? 1));
    const positiveHit = dmg > 0;
    const playerOwned = byC < 0 && owner.hero === this.player.hero;
    const caster = playerOwned && this.playerActor.hp > 0 ? this.player
      : companion?.human && !companion.spectator && companion.state === 'active' && compActor(this, companion).hp > 0 ? companion.nativeCaster : undefined;
    const strike = caster?.execution;
    const execution = o.kind === 'execution' && o.source === 'melee' && !!strike?.contact
      && strike.targets[strike.index] === e && canExecuteEnemy(this, e);
    if (o.kind === 'execution' && !execution) return false;
    this.damageOwners.set(e, owner);
    const family = positiveHit && caster?.hero === 'natalie' && o.source === 'magic' ? natalieSpellFamily(o.kind) : undefined;
    if (dmg > 0 && byC < 0) { this.combo++; this.comboT = 3; if (this.combo > this.stats.bestCombo) this.stats.bestCombo = this.combo; }
    if (en.state === 'emerge' && o.source === 'melee') { /* behind barricade: still hittable */ }
    // frontal shield block (§8.2 Shieldbearer, Bull/Ram masks)
    let blocked = false, guardBroken = false;
    const guards = (en.def.frontalBlock || (en.mask && MASKS[en.mask].guard)) && en.guardBroken <= 0 && a.stun <= 0 && en.state !== 'knockdown' && en.state !== 'stagger';
    if (guards && !o.ignoreBlock && o.fromX !== undefined) {
      const toAtt = Math.atan2(o.fromX - t.x, o.fromZ! - t.z); const facing = Math.abs(wrapAngle(toAtt - t.yaw)) < Math.PI / 3;
      if (facing) {
        if (o.guardBreak || o.heavy) {
          guardBroken = true; en.guardBroken = 3; en.state = 'stagger'; en.t = 1.0;
          this.releaseTokens(e); this.emit({ t: 'block', x: t.x, z: t.z, broke: true, ...(byC >= 0 ? { companionSlot: byC } : {}) }); dmg *= 0.6;
        } else { blocked = true; dmg *= o.source === 'gun' ? 0.25 : 0.1; }
      }
    }
    const blueChain = !blocked && caster && family ? this.heroTechniques.completesChain(en, caster, family, this.time) : false;
    const flankShot = !blocked && positiveHit && caster?.hero === 'wayward' && o.source === 'gun' && !!o.weak
      && isFlankShot(t, o.launchOrigin?.x ?? o.fromX, o.launchOrigin?.z ?? o.fromZ);
    const revealed = a.reveal > 0;
    const lostTarget = en.lostTarget > 0;
    const selectedSpecialization = options?.combatLoadout?.specialization;
    const specialization = !blocked && positiveHit && caster && selectedSpecialization ? specializationForHit(caster.hero, selectedSpecialization, {
      ...o, blueChain, flankShot, revealed, target: t, lostTarget,
    }) : undefined;
    if (!blocked) {
      if (positiveHit && o.source !== 'other') dmg *= this.stagedMaskOpening(e, en, a, o, guardBroken);
      if (en.def.armor) dmg *= 1 - en.def.armor / (en.def.armor + 50 * Math.max(1, this.round * 0.5));
      if (en.state === 'knockdown' || en.state === 'stagger') dmg *= 1.15;
      if (o.combatSnapshot) dmg *= snapshotDamageMultiplier(o.combatSnapshot, o.source, en.def.faction);
      else if (options) dmg *= combatDamageMultiplier(options, o.source, en.def.faction);
      if (options) dmg = this.applyCharcoal(dmg, o.source, options.persistentBonus, companion);
      if (blueChain) dmg *= BLUE_CHAIN_MULTIPLIER;
      if (flankShot) dmg *= FLANK_SHOT_MULTIPLIER;
      if (specialization?.kind === 'damage') dmg *= specialization.multiplier;
      dmg = Math.max(1, dmg);
      // Horde's first wave is an on-ramp. Campaign encounters keep their authored health.
      if (!this.arena.campaignCell && this.round === 1 && !en.elite && !en.def.elite && en.def.id !== 'masked_eight' && o.source !== 'other' && o.kind !== undefined) dmg = Math.max(dmg, a.hp);
    }
    let recruitHit: ReturnType<typeof recruitDamageMod> | null = null;
    if (!blocked && o.source !== 'other' && byC < 0 && isRecruitKit(this.player.hero)) { recruitHit = recruitDamageMod(this, e, dmg, o); dmg = recruitHit.dmg; if (recruitHit.crit) o = { ...o, crit: true }; if (recruitHit.execute) dmg = Math.max(dmg, a.hp + 1); }
    this.lastHitRevealed = !!recruitHit?.revealed; this.lastHitBackstab = !!recruitHit?.backstab;
    const landed = execution ? a.hp : Math.min(a.hp, Math.max(0, dmg));
    a.hp -= landed; a.flash = 0.08; this.stats.damageDealt += landed;
    if (byC >= 0) { this.stats.companionDamage += landed; if (a.hp <= 0) this.stats.companionKills++; }
    this.addBossDamage(en, landed);
    const feedback = landed > 0 && (o.source !== 'other' || o.playerTrap) ? this.combatFeedbackOwner(owner) : undefined;
    if (this.impactPauseEnabled && !blocked && landed > 0) {
      const impactPause = feedback ? o.impactPause ?? 0 : 0;
      a.hitstop = Math.max(a.hitstop, o.hitstop ?? 0, impactPause);
      if (feedback && impactPause > 0) {
        const attacker = this.world.get(feedback.actor, 'actor')!;
        attacker.hitstop = Math.max(attacker.hitstop, impactPause);
      }
    }
    if (!blocked && o.knock && o.fromX !== undefined) {
      const w = [1.3, 1, 0.6, 0.3][en.def.weight] ?? 1; const dx = t.x - o.fromX, dz = t.z - o.fromZ!; const l = Math.hypot(dx, dz) || 1;
      a.knockX += (dx / l) * o.knock * w * 6; a.knockZ += (dz / l) * o.knock * w * 6;
      en.knockbackT = Math.max(en.knockbackT, Math.min(0.38, 0.16 + Math.abs(o.knock) * 0.08));
    }
    const killed = a.hp <= 0;
    const mat = blocked ? 'metal' : en.def.bodyless ? 'smoke' : en.def.frontalBlock || en.def.armor > 8 ? 'metal' : 'flesh';
    const impact = { x: t.x, y: o.y ?? 1.3, z: t.z, ...(byC >= 0 ? { companionSlot: byC } : {}) };
    this.emit({ t: 'hit', ...impact, dmg: Math.round(landed), crit: !blocked && !!o.crit, weak: !blocked && !!o.weak,
      mat, killed, source: o.source, heavy: !blocked && !!o.heavy, ...(blocked ? { blocked } : {}), ...(feedback ? { feedback } : {}) });
    const finisher = !blocked && positiveHit && o.kind === 'finisher';
    if (!blocked && landed > 0) {
      const lesson = this.hordeLessons;
      if (lesson) {
        const key = this.valorPool(owner);
        if (guardBroken) {
          const stamina = lesson.guardBreak(key, this.time);
          if (stamina) {
            if (playerOwned) this.player.stamina = Math.min(100, this.player.stamina + stamina);
            else if (companion) companion.combatStamina = Math.min(100, (companion.combatStamina ?? 100) + stamina);
            this.noteHordeLesson('masons_grip');
          }
        }
        if (o.source === 'gun' && o.weak && lesson.precision(key, this.time)) this.noteHordeLesson('orrery_lens');
        if (caster && o.source === 'magic' && !o.noValor) lesson.mark(key, en, this.time);
        if (caster && o.source === 'melee') {
          const resource = lesson.touchMark(key, en, this.time);
          if (resource) {
            if (caster.hero === 'natalie') caster.radiance = Math.min(caster.radianceMax, caster.radiance + resource);
            else caster.focus = Math.min(caster.focusMax, caster.focus + resource);
            this.noteHordeLesson('sap_circuit');
          }
        }
      }
      if (caster && family) {
        const radiance = this.heroTechniques.recordChainHit(en, caster, family, this.time, blueChain);
        if (blueChain) {
          if (this.onHordeCombat && this.heroTechniques.recordDistinctChain(en, owner)) this.onHordeCombat(owner, { blueChains: 1 });
          this.emit({ t: 'heroTechnique', kind: 'blue_chain', radiance, ...impact });
        }
      }
      if (flankShot && caster && this.heroTechniques.allowFlankCue(caster, this.time)) {
        this.emit({ t: 'heroTechnique', kind: 'flank_shot', ...impact });
      }
      if (caster && specialization) this.heroTechniques.applySpecialization(this, caster, specialization, e, a, companion);
      if (finisher && o.source === 'melee' && o.riposte) this.emit({ t: 'riposte', ...impact });
    }
    if (!blocked && !o.noValor && o.source !== 'other') {
      if (guardBroken) this.awardCombatValor(e, 'guard', byC, owner);
      if (o.weak) this.awardCombatValor(e, 'weak', byC, owner);
      if (this.round > 1 && a.hp <= a.maxHp * 0.5) this.awardCombatValor(e, 'pressure', byC, owner);
    }
    if (!killed && !blocked) {
      const midAttack = en.state === 'windup' || en.state === 'aim';
      const exposedHound = en.hordeSpecialist === 'margin_hound' && a.reveal > 0 && o.source !== 'other';
      const heavyOrPrecision = o.source === 'melee' && o.heavy || o.source === 'gun' && o.weak;
      const canInterrupt = en.hordeSpecialist === 'keystone_breaker' || en.hordeSpecialist === 'root_tender'
        || en.hordeSpecialist === 'drowned_ember_seer' || en.hordeSpecialist === 'glass_chain_cantor' || en.hordeSpecialist === 'crown_standard_bearer';
      const stagger = this.hordeLessons && o.source === 'melee' && o.heavy && en.def.id !== 'masked_eight'
        ? this.hordeLessons.landedHeavy(this.valorPool(owner), this.time) : 0;
      if (o.stun) { a.stun = Math.max(a.stun, o.stun); }
      if (o.knockdown && en.def.weight < 3 && en.def.id !== 'masked_eight') { en.state = 'knockdown'; en.t = 2.0; en.finisherT = 2.0; this.releaseTokens(e); }
      else if (!guardBroken && (o.heavy || o.weak) && en.def.weight <= 1 && en.state !== 'knockdown') { if (en.state === 'windup' && !o.heavy) { /* light hits don't interrupt */ } else { en.state = 'stagger'; en.t = o.heavy ? 0.55 : 0.3; this.releaseTokens(e); } }
      else if (o.source === 'melee' && en.def.weight === 0 && en.state !== 'knockdown') { en.state = 'stagger'; en.t = 0.25; this.releaseTokens(e); }
      if (en.state !== 'knockdown' && (midAttack && (canInterrupt && heavyOrPrecision || exposedHound) || stagger > 0)) {
        const alreadyStaggered = en.state === 'stagger' ? en.t : 0;
        en.state = 'stagger'; en.t = Math.max(.45, alreadyStaggered + stagger);
        this.releaseTokens(e);
        if (stagger) this.noteHordeLesson('wall_drill');
      }
      if (this.companions.length && o.kind !== 'duo' && o.source !== 'other' && (en.state === 'stagger' || en.state === 'knockdown')) noteDuoHit(this, e, byC);
    } else if (killed) this.killEnemy(e, o.source, execution ? 'execution' : finisher ? 'finisher' : o.heavy ? 'heavy' : o.kind === 'finisher' ? o.source : o.kind ?? o.source, {
      revealed: !blocked && revealed,
      backstab: !blocked && isBackstabHit({ ...o, target: t, lostTarget }),
      playerTrap: o.playerTrap,
    });
    return killed;
  }
  /** Captured ownership survives delayed kills and party-slot reuse. */
  rollLoot(en: { elite: boolean; def: { id: string; elite?: boolean } }, owner = this.player.hero, companion = -1, profileId?: string | null) {
    const boss = en.def.id === 'masked_eight'; if (!boss && !(en.elite || en.def.elite)) return;
    const it = dropFor(this.lootRng, boss ? 'boss' : 'elite', itemLevel(this.round, this.opts.difficulty), this.opts.rank, owner); if (it) { it.owner = owner; if (this.onInventoryPickup) this.receiveInventoryLoot(it, { hero: owner, companion, profileId }); else if (!this.onLootDrop?.(it, companion, profileId)) this.bankLoot(it); else this.emit({ t: 'loot', name: it.name, rarity: it.rarity }); }
  }
  bankLoot(it: Item, owner: RewardOwner = { hero: it.owner ?? this.player.hero, companion: -1, profileId: this.primaryProfileId }): void {
    it.owner ??= this.player.hero;
    if (this.onInventoryPickup) {
      this.receiveInventoryLoot(it, owner); return;
    }
    if (this.pack.length >= this.packMax) { this.salvaged++; this.emit({ t: 'message', text: `Pack full: ${it.name} salvaged for Battle-Dust` }); return; }
    this.pack.push(it); this.emit({ t: 'loot', name: it.name, rarity: it.rarity });
  }
  protected collectOwnedGear(item: Item, owner: RewardOwner): import('./types').InventoryPickupResult {
    return this.onInventoryPickup?.(item, owner) ?? 'ignored';
  }
  receiveInventoryLoot(item: Item, owner: RewardOwner) {
    const result = this.collectOwnedGear(item, owner);
    if (result === 'accepted') this.emit({ t: 'loot', name: item.name, rarity: item.rarity });
    else if (result === 'full') { this.spawnGearPickup(item, owner); this.emit({ t: 'message', text: `Carry full: ${item.name} remains here for its owner`, kind: 'warn' }); }
    return result;
  }
  spawnGearPickup(item: Item, owner: RewardOwner) {
    if (this.world.query('pickup').some(e => { const p = this.world.get(e, 'pickup')!; return p.item?.uid === item.uid && p.owner?.profileId === owner.profileId; })) return;
    const companion = this.companions.find(c => c.hero === owner.hero && (owner.profileId ? c.rewardProfile === owner.profileId : !c.rewardProfile));
    const t = companion ? this.world.get(companion.e, 'tf') ?? this.playerTf : this.playerTf;
    this.spawnPickup('gear', t.x, t.z, 0);
    const e = this.world.stores.pickup.entities.at(-1)!;
    Object.assign(this.world.get(e, 'pickup')!, { item, owner: { ...owner }, life: Infinity });
  }
  salvaged = 0;
  protected canRewardEnemyKill(_e: Entity) { return true; }
  killEnemy(e: Entity, source: string, kind: string, hit?: EnemyKillContext) {
    const a = this.world.get(e, 'actor')!; const en = this.world.get(e, 'enemy')!; const t = this.world.get(e, 'tf')!;
    if (!a || !en || !t || a.dead) return;
    const damageOwner = this.damageOwners.get(e);
    const owner = damageOwner ?? { hero: this.player.hero, companion: -1 };
    const feedback = damageOwner && (source !== 'other' || hit?.playerTrap) ? this.combatFeedbackOwner(damageOwner) : undefined;
    const scoring = this.perfectState(owner.hero, owner.companion);
    const eligible = this.canRewardEnemyKill(e);
    const perfect = eligible && this.perfectRemaining(owner.hero, owner.companion) > 0;
    this.addBossDamage(en, Math.max(0, a.hp));
    // Commit death before observers can re-enter the damage/drop path.
    a.dead = true; a.deadT = 0; a.hp = 0; en.state = 'dead'; this.releaseTokens(e);
    a.burn = 0; a.burnDps = 0; delete a.burnOwner;
    if (eligible && kind !== 'execution' && feedback) {
      const player = feedback.seat === 'primary' ? this.player : this.companionForOwner(owner)?.nativeCaster;
      if (player?.hero === owner.hero) recordExecutionKill(player, this.world.get(feedback.actor, 'actor')!);
    }
    let hordeKill: Extract<SimEvent, { t: 'enemyDeath' }>['hordeKill'];
    if (eligible) {
      this.battleTally.record(owner, source, hit?.playerTrap);
      if (!this.arena.campaignCell) {
        const id = hordeEnemyId(en);
        // Explicit player traps share an environmental damage source with ambient kills.
        // A delayed P2 action keeps its captured profile after a disconnect.
        const ownedHit = source !== 'other' || hit?.playerTrap;
        const credit: HordeKillCredit = !ownedHit ? 'other' : owner.companion < 0 ? 'p1' : owner.profileId ? 'p2' : 'other';
        hordeKill = { id, owner, credit, total: noteHordeKill(this.hordeKills, id, credit) };
        this.onHordeKill?.(owner, id, credit);
      }
      const coins = Math.max(1, Math.round(enemySilver(this.coinRng, this.round, en.elite || !!en.def.elite || en.def.id === 'masked_eight') * this.enemyRewardMultiplier()));
      this.silverEarned[owner.hero] = (this.silverEarned[owner.hero] ?? 0) + coins;
      this.onSilverDrop?.(owner.hero, coins, owner.companion, owner.profileId);
      if (source !== 'other') this.onHordeCombat?.(owner, {
        [source === 'gun' ? 'gunKills' : source === 'magic' ? 'magicKills' : 'meleeKills']: 1,
        revealedKills: (kind === 'burn' ? a.reveal > 0 : hit?.revealed) ? 1 : 0,
        backstabs: hit?.backstab ? 1 : 0,
      });
      this.emit({ t: 'silver', amount: coins, hero: owner.hero, x: t.x, y: t.y, z: t.z, companion: owner.companion, profileId: owner.profileId });
    }
    this.kills++; this.killsRound++; this.stats.kills++; if (this.lastHitRevealed) { this.stats.revealedKills++; onPlayerKill(this, true); } if (this.lastHitBackstab) this.stats.backstabs++;
    if (source === 'gun') { this.stats.gunKills++; this.roundGunKills++; } else if (source === 'magic') { this.stats.magicKills++; this.roundMagicKills++; } else { this.stats.meleeKills++; this.roundMeleeKills++; }
    const base = en.elite || en.def.elite || en.def.id === 'masked_eight' ? 250 : kind === 'finisher' ? 130 : kind === 'heavy' ? 90 : en.def.valor;
    if (perfect) { scoring.perfectKills++; this.stats.perfectKills++; this.roundPerfectKills++; }
    const playerOwned = owner.companion < 0 && owner.hero === this.player.hero;
    const companion = this.companionForOwner(owner);
    const mods = this.damageOptions(owner, companion)?.persistentBonus;
    const finisherMods = kind === 'finisher' ? mods : undefined;
    const previousReward = this.killValorReward;
    this.killValorReward = { ...owner, perfect };
    try { if (eligible) this.addValor(base + (finisherMods?.valorFinisher ?? 0), t.x, t.z, 'kill'); }
    finally { this.killValorReward = previousReward; }
    if (eligible && finisherMods && finisherMods.finisherHeal > 0) {
      const actor = playerOwned ? this.playerActor : companion?.state === 'active' ? compActor(this, companion) : undefined;
      if (actor && !actor.dead && actor.hp > 0) actor.hp = Math.min(actor.maxHp, actor.hp + actor.maxHp * finisherMods.finisherHeal);
    }
    if (eligible) this.rollLoot(en, owner.hero, owner.companion, owner.profileId);
    this.damageOwners.delete(e);
    this.emit({ t: 'enemyDeath', e, x: t.x, z: t.z, bodyless: !!en.def.bodyless, id: en.def.id, perfect, ...(hordeKill ? { hordeKill } : {}), ...(feedback ? { feedback } : {}) });
    // Hooded Servant: the empty robe pours smoke into nearby servants (+20% HP/damage, taller) unless shredded by a heavy/finisher/crit kill
    if (en.def.id === 'hooded_servant') {
      const shredded = kind === 'heavy' || kind === 'finisher' || kind === 'trap' || kind === 'wave';
      if (!shredded) for (const o of this.enemiesNear(t.x, t.z, 5)) { const oe = this.world.get(o, 'enemy')!; const oa = this.world.get(o, 'actor')!; if (oe.def.faction !== 'servant' || this.trackedBosses.has(oe) || (oe.smoke ?? 0) >= 3) continue;
        oe.smoke = (oe.smoke ?? 0) + 1; oa.maxHp *= 1.2; oa.hp *= 1.2; oe.dmg *= 1.2; oa.height *= 1.07; }
      this.emit({ t: 'cast', kind: shredded ? 'robe_shred' : 'robe_smoke', x: t.x, y: 1, z: t.z });
    }
    // Masked Eight: killing one empowers the rest (§9.2)
    if (this.trackedBosses.has(en)) {
      this.bossAlive--; for (const o of this.world.query('enemy')) { const oe = this.world.get(o, 'enemy')!; if (oe.def.id === 'masked_eight' && oe.state !== 'dead') { oe.empowered++; oe.dmg *= 1.12; oe.speed *= 1.06; } }
      if (this.bossAlive > 0) this.emit({ t: 'message', text: `A mask falls. ${this.bossAlive} remain — and they grow fiercer`, kind: 'warn' });
      else { this.emit({ t: 'message', text: 'The Masked Eight are broken!', kind: 'big' }); this.stats.loot.push('mask_fragment'); }
    }
    // meter (§4.6) + variety bonus + weave bonus (§4.10)
    const p = this.player; const types = scoring.lastKillTypes; types.push(source + ':' + kind); if (types.length > 3) types.shift();
    let g = 10; if (types.length === 3 && new Set(types).size === 3) g *= 1.5;
    if (types.length >= 2 && types[types.length - 1].split(':')[0] !== types[types.length - 2].split(':')[0]) g *= 1.1;
    this.addMeter(g, owner.hero, owner.companion); scoring.idleT = 0;
    const caster = playerOwned ? p : companion?.human ? companion.nativeCaster : undefined;
    if (caster) {
      caster.killsNoHit++;
      if (caster.hero === 'wayward' && caster.killsNoHit % 5 === 0) caster.showman = Math.min(15, caster.showman + 1);
    }
    if (!eligible) return;
    // Healing Draught drops: 7% regular, 20% elite/boss, Bread up to 30%;
    // No Bread Shared still applies through the omen multiplier.
    const bread = p.lamps.includes('bread');
    const healingElite = en.elite || !!en.def.elite || en.def.id === 'masked_eight';
    if (this.rng.chance(healthDropChance(healingElite, bread, this.omen.healMul))) this.spawnPickup('health', t.x, t.z, healthDropValue(bread));
    if (en.elite && this.rng.chance(0.25)) this.spawnPickup('weapon', t.x + 0.6, t.z, 0, en.def.id.startsWith('orc') ? 'orc_cleaver' : 'bell_lance', owner);
    if (en.elite && this.rng.chance(0.03) && !this.personalValor) this.spawnPickup('ammo', t.x - 0.6, t.z, 1);
    if (en.elite) this.stats.loot.push(this.rng.pick(['battle_dust', 'orc_iron', 'rare_relic', 'silver_pouch']));
    if (this.rng.chance(0.04)) this.stats.loot.push('loose_page');
  }
  releaseTokens(e: Entity) {
    this.tokens.melee.delete(e); this.tokens.ranged.delete(e);
    const en = this.world.get(e, 'enemy');
    if (en) { en.token = 0; delete en.specialistTarget; delete en.specialistAlly; }
  }
  /** Accessors select the correct hero immediately, including campaign's in-place hero switches. */
  bindPerfectState<T extends PerfectState & { hero: HeroId }>(actor: T, companion = -1): T {
    for (const key of PERFECT_FIELDS) Object.defineProperty(actor, key, {
      enumerable: true, configurable: true,
      get: () => this.perfectState(actor.hero, companion)[key],
      set: (value: PerfectState[typeof key]) => { Object.assign(this.perfectState(actor.hero, companion), { [key]: value }); },
    });
    return actor;
  }
  perfectState(hero = this.player.hero, companion = -1): PerfectState {
    const key = `${companion}:${hero}`;
    let state = this.perfectStates.get(key);
    if (!state) { state = newPerfectState(); this.perfectStates.set(key, state); }
    // A dip/refill while the window is active must never arm another window.
    if (this.time >= state.perfectUntil && state.tier < 3) state.perfectArmed = true;
    return state;
  }
  perfectRemaining(hero = this.player.hero, companion = -1): number {
    return Math.max(0, this.perfectState(hero, companion).perfectUntil - this.time);
  }
  addMeter(n: number, hero = this.player.hero, companion = -1) {
    const p = this.perfectState(hero, companion); const before = p.tier; p.meter = clamp(p.meter + n, 0, 450);
    p.tier = p.meter >= 450 ? 3 : p.meter >= 250 ? 2 : p.meter >= 100 ? 1 : 0;
    if (p.tier < 3 && this.time >= p.perfectUntil) p.perfectArmed = true;
    if (before < 3 && p.tier === 3 && p.perfectArmed && this.time >= p.perfectUntil) {
      p.perfectUntil = this.time + PERFECT_DURATION; p.perfectArmed = false;
      this.emit({ t: 'message', text: `${HEROES[hero].name}: Perfect mode · 30s · +50% kill Valor`, kind: 'big' });
    }
    if (p.tier !== before && companion < 0 && hero === this.player.hero) this.emit({ t: 'tier', tier: p.tier });
  }
  /** damage to player via player module (block/parry/dodge resolution) */
  hitPlayer(from: Entity | null, dmg: number, o: { guardBreak?: boolean; unblockable?: boolean; projectile?: boolean; magic?: boolean; fromX: number; fromZ: number; knock?: number; fire?: boolean }): 'hit' | 'blocked' | 'parried' | 'perfect' | 'dodged' | 'absorbed' {
    return playerTakeHit(this, from, dmg * this.incomingDamageMultiplier(), o);
  }

  spawnPickup(kind: import('./types').Pickup['kind'], x: number, z: number, value: number, weapon?: string, owner?: RewardOwner) {
    if (kind === 'weapon' && weapon && this.opts.noHordeFirearms && isFirearm(weapon)) return;
    const e = this.world.create(), y = (this.arena.campaignCell ? this.arena.terrainHeight?.(x, z) ?? 0 : 0) + .4; this.world.add(e, 'tf', { x, y, z, px: x, py: y, pz: z, yaw: 0, vx: 0, vy: 3, vz: 0 });
    this.world.add(e, 'pickup', { kind, value, weapon, ...(owner ? { owner: { ...owner } } : {}), life: kind === 'weapon' ? this.onWeaponPickup ? Infinity : 30 : 25 });
  }
  stepPickups(dt: number) {
    const pt = this.playerTf; const pa = this.playerActor;
    for (const e of this.world.query('pickup')) {
      const p = this.world.get(e, 'pickup')!; const t = this.world.get(e, 'tf')!;
      const floor = (this.arena.terrainHeight?.(t.x, t.z) ?? 0) + .35;
      p.life -= dt; t.vy -= 12 * dt; t.y = Math.max(floor, t.y + t.vy * dt); if (t.y <= floor) t.vy = 0;
      if (p.life <= 0) { this.world.destroy(e); continue; }
      const d2 = this.primaryInPlay ? dist2(t.x, t.z, pt.x, pt.z) : Infinity;
      if (p.kind === 'ammo' && this.personalValor) {
        const closeEnough = (distance: number, y: number) => distance < 1.6 * 1.6 && Math.abs(t.y - y) < 2.2;
        const candidates: { buyer: Player; distance: number }[] = [];
        if (pa.hp > 0 && closeEnough(d2, pt.y)) candidates.push({ buyer: this.player, distance: d2 });
        for (const companion of this.companions) {
          if (!companion.human || !companion.nativeCaster || !this.inLocalPlay(companion.e) || companion.spectator
            || companion.state !== 'active' || compActor(this, companion).hp <= 0) continue;
          const other = compTf(this, companion), distance = dist2(t.x, t.z, other.x, other.z);
          if (closeEnough(distance, other.y)) candidates.push({ buyer: companion.nativeCaster, distance });
        }
        for (const { buyer } of candidates.sort((a, b) => a.distance - b.distance)) {
          const collected = collectHordeAmmo(this, buyer);
          if (!collected) continue;
          this.emit({ t: 'message', text: `${HEROES[buyer.hero].name}: +${collected.rounds} ${collected.unit}${collected.rounds === 1 ? '' : 's'} · ${collected.weapon}`, kind: 'info' });
          this.world.destroy(e);
          break;
        }
        continue;
      }
      if (p.kind === 'weapon' && p.weapon) {
        const primary = (!p.owner?.profileId || p.owner.profileId === this.primaryProfileId) && (!p.owner || p.owner.hero === this.player.hero);
        const companion = primary ? undefined : this.companions.find(c => c.hero === p.owner?.hero && c.rewardProfile === p.owner?.profileId);
        const target = primary ? this.player : companion?.nativeCaster;
        const targetTf = primary ? this.primaryInPlay ? pt : undefined : companion && this.inLocalPlay(companion.e) ? this.world.get(companion.e, 'tf') : undefined;
        if (target && targetTf && dist2(t.x, t.z, targetTf.x, targetTf.z) < 1.6 * 1.6 && giveWeapon(this, target, p.weapon, { item: p.item, source: 'pickup' })) this.world.destroy(e);
        continue;
      }
      if (p.kind === 'gear' && p.item && p.owner) {
        const primary = (!p.owner.profileId || p.owner.profileId === this.primaryProfileId) && p.owner.hero === this.player.hero;
        const companion = this.companions.find(c => c.hero === p.owner!.hero && (p.owner!.profileId ? c.rewardProfile === p.owner!.profileId : !c.rewardProfile));
        const target = primary ? this.primaryInPlay ? pt : undefined : companion && this.inLocalPlay(companion.e) ? this.world.get(companion.e, 'tf') : undefined;
        if (target && dist2(t.x, t.z, target.x, target.z) < 1.6 * 1.6) {
          const result = this.collectOwnedGear(p.item, p.owner);
          markFullHordeLoot(p, result === 'full');
          if (result === 'accepted') {
            this.emit({ t: 'loot', name: p.item.name, rarity: p.item.rarity }); this.world.destroy(e);
          }
        }
        continue;
      }
      if (p.kind === 'health' && d2 < 1.6 * 1.6 && pa.hp >= pa.maxHp && giveConsumable(this, this.player, 'draught')) { this.emit({ t: 'message', text: '+1 Healing Draught' }); this.world.destroy(e); continue; }
      if (p.kind === 'health' && d2 < 1.6 * 1.6 && pa.hp < pa.maxHp) { pa.hp = Math.min(pa.maxHp, pa.hp + p.value); this.emit({ t: 'message', text: `+${Math.round(p.value)} health` }); this.world.destroy(e); if (this.player.hero === 'christian') this.addMeter(5);
        if (this.companions.length && (this.player.hero === 'christian' || this.player.lamps.includes('bread'))) shareHeal(this, this.player.hero === 'christian' ? 0.3 : 0.25); } // Shared Bread (§5.1) / Shared-Bread Lamp
      else if (p.kind === 'ammo' && d2 < 1.6 * 1.6) { for (const s of this.player.spoils) if (s?.gun) { s.gun.reserve = Math.round((s.def.gun!.reserve || 0) * 1.0); s.gun.mag = s.def.gun!.mag; s.gun.heat = 0; } this.emit({ t: 'message', text: "Quartermaster's Crate: all guns refilled", kind: 'info' }); this.world.destroy(e); }
    }
  }
  stepHazards(dt: number) {
    for (const h of this.hazards) {
      h.life -= dt;
      if (h.kind === 'fire' && h.dps > 0) {
        for (const e of this.enemiesNear(h.x, h.z, h.r)) {
          const inherited = h.ownerHero === undefined && h.ownerCompanion === undefined ? this.damageOwners.get(e) : undefined;
          this.applyBurn(e, 1.5, h.dps, this.rewardOwner(h.ownerHero ?? inherited?.hero, h.ownerCompanion ?? inherited?.companion ?? -1, h.ownerProfile !== undefined ? h.ownerProfile : inherited ? inherited.profileId ?? null : undefined), 'magic', h.combatSnapshot);
        }
        const radiusSquared = h.r * h.r, amount = h.dps * dt;
        // Hostile fire can down either player. Allied fire still nips at health but cannot kill.
        const damageAt = (hp: number) => h.team === 1 ? amount : Math.min(amount * 0.35, Math.max(0, hp - 0.01)) / this.incomingDamageMultiplier();
        const player = this.playerTf;
        if (dist2(player.x, player.z, h.x, h.z) < radiusSquared)
          this.hitPlayer(null, damageAt(this.playerActor.hp), { unblockable: true, fromX: h.x, fromZ: h.z, fire: true });
        for (const c of this.companions) if (targetable(this, c)) {
          const t = compTf(this, c);
          if (dist2(t.x, t.z, h.x, h.z) < radiusSquared)
            hitCompanion(this, c, damageAt(compActor(this, c).hp), h.x, h.z, 0, { unblockable: true, hazard: true });
        }
      }
      if (h.kind === 'road' && h.yaw !== undefined) {
        // the Remembered Road: a line enemies cannot cross
        const cx = Math.cos(h.yaw), cz = -Math.sin(h.yaw); // line direction (perpendicular to facing)
        for (const e of this.enemiesNear(h.x, h.z, (h.len ?? 10) / 2 + 2)) {
          const t = this.world.get(e, 'tf')!; const a = this.world.get(e, 'actor')!;
          const rx = t.x - h.x, rz = t.z - h.z; const along = rx * cx + rz * cz; if (Math.abs(along) > (h.len ?? 10) / 2) continue;
          const nx = Math.sin(h.yaw), nz = Math.cos(h.yaw); const side = rx * nx + rz * nz;
          if (side > 0 && side < 1.2) { t.x += nx * (1.2 - side); t.z += nz * (1.2 - side); this.applyBurn(e, 0.5, 12 * magicLevelMultiplier(this.opts.heroLevel), this.rewardOwner(h.ownerHero, h.ownerCompanion ?? -1, h.ownerProfile)); }
        }
      }
      if (h.kind === 'rite') for (const e of this.enemiesNear(h.x, h.z, h.r)) { const a = this.world.get(e, 'actor')!; a.hp = Math.min(a.maxHp, a.hp + a.maxHp * 0.05 * dt); } // Cultist rite: mends the servants standing in it until doused
      if (h.kind === 'circle') for (const e of this.enemiesNear(h.x, h.z, h.r)) { const a = this.world.get(e, 'actor')!; a.reveal = Math.max(a.reveal, 1.0); } // Lothen Circle reveals bindings
      if (h.kind === 'ranks' && h.yaw !== undefined) { // The Library Closes Ranks: shelves seal the corridor (both sides)
        const nx = Math.sin(h.yaw), nz = Math.cos(h.yaw); const cx = Math.cos(h.yaw), cz = -Math.sin(h.yaw);
        for (const e of this.enemiesNear(h.x, h.z, (h.len ?? 10) / 2 + 2)) { const t = this.world.get(e, 'tf')!; const rx = t.x - h.x, rz = t.z - h.z;
          if (Math.abs(rx * cx + rz * cz) > (h.len ?? 10) / 2) continue; const side = rx * nx + rz * nz; if (Math.abs(side) < 1.0) { const sgn = side >= 0 ? 1 : -1; t.x += nx * sgn * (1.0 - Math.abs(side)); t.z += nz * sgn * (1.0 - Math.abs(side)); } }
      }
      // 'chains' hazard is visual only: the trap binds at most 3 directly (§26.20)
    }
    this.hazards = this.hazards.filter(h => h.life > 0);
  }
  stepStatus(dt: number) {
    for (const e of this.world.query('actor')) {
      const a = this.world.get(e, 'actor')!; if (a.team !== 1) continue;
      if (a.dead) { a.deadT += dt; if (a.deadT > 1.6) this.world.destroy(e); continue; }
      a.flash = Math.max(0, a.flash - dt); a.stun = Math.max(0, a.stun - dt); a.chill = Math.max(0, a.chill - dt); a.bound = Math.max(0, a.bound - dt); a.reveal = Math.max(0, a.reveal - dt);
      if (a.burn > 0) {
        const tick = Math.min(a.hp, a.burnDps * Math.min(dt, a.burn) * this.outgoingDamageMultiplier());
        const en = this.world.get(e, 'enemy');
        a.burn -= dt; a.hp -= tick;
        this.stats.damageDealt += tick;
        if ((a.burnOwner?.companion ?? -1) >= 0) this.stats.companionDamage += tick;
        if (en) this.addBossDamage(en, tick);
        if (a.hp <= 0) {
          if (a.burnOwner) {
            this.damageOwners.set(e, { ...a.burnOwner });
            if (a.burnOwner.companion >= 0) this.stats.companionKills++;
          }
          this.killEnemy(e, 'magic', 'burn');
        }
      }
      if (a.burn <= 0) { a.burn = 0; a.burnDps = 0; delete a.burnOwner; }
    }
  }
  /** interactable lookup */
  interactable(id: string) { return this.interactables.find(i => i.id === id); }
  openDoor(di: number) {
    const d = this.arena.doors[di]; if (d.open) return;
    setDoorOpen(this.arena, di, true); this.emit({ t: 'door', id: d.id, name: d.name, material: d.material, open: true });
    if (d.link) { const li = this.arena.doors.findIndex(x => x.id === d.link); if (li >= 0 && !this.arena.doors[li].open) { setDoorOpen(this.arena, li, true); } }
    this.flowTimer = 0;
  }
  canRepairBarricade(_ti: number) { return true; }
  setBarricade(ti: number, seg: number) {
    const th = this.arena.thresholds[ti]; const b = th.barricade; const pad = 0.6;
    if (seg > th.segments && !this.canRepairBarricade(ti)) return false;
    // a repair never walls an enemy in (Aseel seed 1051 R5 soft-lock): anyone standing in the window is put back outside it
    if (!this.personalValor && seg > th.segments) for (const e of this.aliveEnemies()) { const t = this.world.get(e, 'tf')!;
      if (t.x < Math.min(b[0], b[2]) - pad || t.x > Math.max(b[0], b[2]) + pad || t.z < Math.min(b[1], b[3]) - pad || t.z > Math.max(b[1], b[3]) + pad) continue;
      t.x = t.px = th.spawn[0] + this.rng.range(-0.4, 0.4); t.z = t.pz = th.spawn[1] + this.rng.range(-0.4, 0.4); const en = this.world.get(e, 'enemy')!; en.threshold = ti; en.state = 'breach'; en.t = 1.2; this.releaseTokens(e); }
    // Losing or replacing a plank on an already closed breach changes its
    // durability, not the collision surface or the navigation costs.
    const changed = setBarricade(this.arena, ti, seg);
    if (changed) this.flowTimer = 0;
    return changed;
  }
  heroDef() { return HEROES[this.player.hero]; }
  isEnemyActor(a: Actor | undefined) { return !!a && a.team === 1 && !a.dead; }
}
