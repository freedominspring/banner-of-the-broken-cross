import { Sim, type EnemyKillContext, type SimOptions } from './sim';
import { HORDE_SPECIALISTS, floorSpecialist } from './horde-specialists';
import { HordeLessons, HORDE_LESSONS, lessonOnFloor, type HordeLessonId } from './horde-lessons';
import { FlowField } from '../engine/grid';
import { Rng } from '../engine/math';
import type { Entity, World } from '../engine/ecs';
import { emptyCommand, type Player, type Spoil, type PlayerCommand, type Transform, type Pickup, type Enemy, type Components, type RewardOwner } from './types';
import { makeDoorInteractables } from './interact';
import type { Arena, Faction, Interactable } from './map';
import { ENEMIES, leadFaction, type EnemyId } from './data/enemies';
import { HEROES } from './data/heroes';
import { isBossRound, isSpecialRound } from './data/rounds';
import { hordeRouteObjective, type HordeRouteMetric } from './horde-routes';
import { rollItem, itemLevel, type Item } from './meta/loot';
import { buildTowerFloor, floorLabel, floorSpecialty, setTowerStairAccess, towerSceneFloors, FLOOR_HEIGHT, STAIR, stairHeight, stairPoint, stairProgress, stairCost, stairRound, towerPressure } from './horde-tower-map';
import { floorDesign, floorOffer, makeFloorItem, type HordeOffer } from './horde-floor-content';
import { roomHazardPhase } from './horde-floor-layout';
import { HORDE_AMMO_STATION_COST, HORDE_AMMO_STATION_NAME, hordeAmmoDenial, refillHordeAmmo } from './horde-ammo';
import { applyFirearmUpgrade, firearmUpgradeQuote, FIREARM_STATION_ID, FIREARM_STATION_NAME, FIREARM_STATION_REF } from './horde-firearm-upgrade';
import { fieldPerkForRef, HordeFieldPerks, INACTIVE_FIREARM_BENCH, INACTIVE_FIREARM_REASON } from './horde-field-perks';
import { hordeWallDisplays, valorPriceText } from './horde-prices';
import { liveShopContext, type ShopPreviewContext } from './shop-previews';
import { hitCompanion, targetable, type Companion } from './companions';
import { MOD_LABEL, type Mods } from './meta/mods';
import { findObjectiveRoute } from './objectives';
import { HordePursuit } from './horde-pursuit';
import { newSecretState } from './secrets';
import { newSetPiece } from './setpieces';
type Contract = { kind: 'kills' | 'magic' | 'melee' | 'repairs'; target: number; start: number; done: boolean };
type FloorRuntime = Pick<Sim, 'catalogue' | 'trapCd' | 'recordCd' | 'secret' | 'setPiece' | 'hazards' | 'tether' | 'fireFront' | 'revealLine' | 'tokens'>;
type Crossing = { from: number; to: number; progress: number; entered: boolean };
type Pursuit = { goalX: number; goalZ: number; expires: number; path: { x: number; z: number }[] };
type PursuitPoint = { x: number; z: number };
type PursuitGoal = { point: PursuitPoint; key: string; floors: number };
type BreachPlan = { floor: number; target: string; until: number; approach?: PursuitPoint; index?: number };
type FloorState = { arena: Arena; claimed: Set<string>; runes: Set<string>; cycle: number; contracts: Contract[]; trait: number; clears: number; metrics: Record<HordeRouteMetric, number>; routeDone: boolean; vented: WeakSet<Enemy>; pickups: { tf: Transform; pickup: Pickup }[]; runtime: FloorRuntime | null; flow?: FlowField; flowTimer?: number; flowCell?: number; interactables?: Interactable[] };
export const CONTRACT_NAMES = { kills: 'Cull the host', magic: 'Arcane testimony', melee: 'Steel and courage', repairs: 'Keep the shelves standing' };
export const FLOOR_TRAITS = ['Relic tide · +20% Valor', 'Restless host · enemies move 12% faster', 'Brittle host · 20% less enemy health, 12% faster', 'Treasure tide · +5% ordinary gear drop chance'];
type HordeWaveTheme = { name: string; response: string; weights: Partial<Record<EnemyId, number>> };
const SHIELD_LINE: HordeWaveTheme = { name: 'Shield Line', response: 'Break their guard with a heavy strike or move behind it.', weights: { orc_shieldbearer: 2.5, orc_spearman: 1.35, orc_archer: .7 } };
const CROSSFIRE: HordeWaveTheme = { name: 'Crossfire', response: 'Use cover, then close on the archers.', weights: { orc_archer: 2.2, orc_grunt: 1.25, cultist_invoker: .55, bead_thrower: .65 } };
const RITE_WATCH: HordeWaveTheme = { name: 'Rite Watch', response: 'Interrupt the invokers before their circles take hold.', weights: { cultist_invoker: 2.2, hooded_servant: 1.25, orc_archer: .55 } };
const OPENING_THEMES: Partial<Record<number, HordeWaveTheme>> = { 4: SHIELD_LINE, 6: CROSSFIRE, 8: RITE_WATCH };
const ENDLESS_THEMES: Partial<Record<number, HordeWaveTheme>> = { 1: SHIELD_LINE, 2: CROSSFIRE, 3: RITE_WATCH, ...OPENING_THEMES };
const waveTheme = (round: number) => round < 10 ? OPENING_THEMES[round] : ENDLESS_THEMES[round % 10];
export type FloorPurchaseRequest = { floor: number; id: string; cost: number; hero: import('./data/heroes').HeroId; offer?: HordeOffer; owner?: RewardOwner };
export type FloorPurchaseHooks = {
  /** Pure, synchronous capacity check. Return a reason string to explain a denial. */
  canReceiveItem?: (request: FloorPurchaseRequest) => boolean | string;
  /** Read-only preview of the worn item and current carry capacity. */
  describeComparison?: (offer: HordeOffer, stats?: ShopPreviewContext) => string;
  /** Atomic synchronous insertion: false/throw must leave the inventory unchanged.
   * Return true only after storing the item; do not also handle the loot event. */
  receiveItem?: (item: Item, request: FloorPurchaseRequest) => boolean;
  /** Persistence/notification runs only after successful insertion and purchase
   * commit. Failure here cannot refund an item that has already been inserted. */
  onItemCommitted?: (item: Item, request: FloorPurchaseRequest) => void;
};
export type HordeTowerOptions = SimOptions & { floorPurchaseHooks?: FloorPurchaseHooks };
export const HORDE_GUIDE = [
  ['Your first steps', 'Survive automatically advancing rounds. Defeat enemies for Valor and character Silver. The Threshold offers a Monument Sledge with guard break and a Travel Coat with extra health. Hold Interact at a door to buy its wing, then check the stock preview. Equipment and character progress persist.'],
  ['Climb or descend', 'Stairs unlock at cleared rounds 1 / 3 / 6 / 10 for 1250 / 2500 / 4500 / 7000 Valor. Purchased stairs stay traversable during waves and intermissions. Walk north, cross the turning landing, then south into the next floor; reverse to return. Each player travels independently. Enemies can follow and fight on the stairs, which use the lower floor’s danger and rewards.'],
  ['Floor specialties', 'Every room offers distinct fixed equipment or a bounded lesson, plus a discoverable secret. Wall displays show exact effects, Valor prices and ownership. Clear a wave on the floor and open its room to purchase; each offer sells once per run. Gear needs inventory space and must be equipped in Inventory. Lessons last this run and disclose their total cap.'],
  ['Ammunition', 'Fallen enemies leave supplies for compatible weapons. The Ammunition Station refills the buyer’s carried ammunition using their Run Valor. Its wall display lists the weapons it services.'],
  ['Signature lessons', 'Each arrival wing sells a different run-only lesson after its first clear. A player can keep two active at once. A third purchase names the lesson it will replace before you hold Interact. Each floor also introduces its own enemy and its counterplay.'],
  ['Double-edged danger', 'Distance above OR below floor 0 raises your melee, gun and spell damage AND all incoming enemy damage by x1.5 / x2.25 / x3.25 / x4.5. Horizontal distance does nothing. Rewards rise x1.5 / x2.1 / x2.9 / x4. Returning toward 0 lowers both. Dodge, parry and heal before entering the red zone.'],
  ['Read the route', 'Before opening a stair, check the next wave, its destination’s optional objective and cache reward. Each route cache can be earned once per run. The Drowned Reliquaries vents also stagger the first time they catch an enemy.'],
  ['Masked Eight returns', 'From Wave 20, the masks attack in pairs. Pursue guard breaks, interrupts and ripostes to expose them. Ordinary reinforcements approach between pairs. Choose The Eight Unbound Omen to face the full host at once.'],
  ['Bronze Doors', 'After Wave 5, choose a gear slot for Uncommon equipment on your first qualifying extraction. Push to Wave 10 for Rare. Ordinary XP, Silver and carried gear still bank when the run ends.'],
  ['Explore and replay', 'Each floor has 12 wings, four treasure caches, three runes and a sealed vault. Clear a wave on that floor to awaken its treasure and runes. Two seeded contracts per floor refresh every three completed waves, with varying host traits. A cache, rune or discovery pays only once per run. Returning does not refill it. Ordinary enemies can also drop permanent gear.'],
  ['Grow your character', 'XP is banked on death, Exit Match or extraction. Hero Mastery reaches level 30 independently of Warden Rank and is shared with Campaign. Every Mastery level grants an attribute point and a Pilgrim Mark. Open Inventory → Training to spend Vitality, Arcana, Might and Agility points. Equip stronger items in Items.'],
  ['Skills and weapon upgrades', 'Inventory → Skills spends your hero’s Pilgrim Marks on the existing skill tree immediately. The Archive’s Wardens’ Gallery also offers those skills and profile-wide battle arts. Rank 4 unlocks Storm-Tempering Font tiers I/II; Rank 18 unlocks III. On floor 0, find the free Catalogue Slip in the Paper-Bird wing and open the Ember-Rain door. Other floors require only the door’s Valor price. Temper your held weapon at the Font.'],
  ['Three purses, no confusion', 'Valor buys doors, stair gates and weapons only for this run. Silver belongs to the character who earns it. Inventory → Purse converts Silver 1:1 into profile-wide Gold for Archive purchases. Gear can be traded at the library quartermaster between waves; story-essential gear retains its sale warning.'],
  ['Automatic rounds', 'Round one starts automatically after 6 seconds. Each cleared round gives you 22 seconds before the next round starts automatically, wherever you are on the floor. No bell or objective is required. Pause → Skip round countdown is an optional shortcut. Map and menus pause the game. The countdown continues during travel; a wave never requires the party to gather on one floor. No match-summary interruption between rounds.'],
] as const;

/** Opt-in Horde implementation. Campaign never instantiates this class. */
export class HordeTowerSim extends Sim {
  floor = 0; floors = new Map<number, FloorState>(); unlocked = new Set([0]);
  bonusXp = 0; guideVisible = true;
  private crossings = new Map<Entity, Crossing>();
  private readonly discovered = new Set([0]);
  private readonly gateContributions = new Map<number, number>();
  private readonly paths = new Map<Entity, Pursuit>();
  private readonly pursued = new Map<Entity, Entity>();
  private readonly pursuit = new HordePursuit();
  private readonly breachPlans = new WeakMap<Enemy, BreachPlan>();
  private readonly companionGoals = new Map<Entity, { floor: number; until: number; shopWave: number }>();
  private sceneRevision = '';
  private firearmUpgradeInFlight = false;
  onFirearmUpgrade?: (buyer: Player, weapon: Spoil) => boolean;
  override get personalValor() { return true; }
  get sceneKey() { return this.sceneRevision; }
  get stair() { return this.stairFor(this.player.e); }
  stairFor(e: Entity) { return this.crossings.get(e) ?? null; }
  override onStairs(e: Entity) { return !!this.crossings.get(e)?.entered; }
  floorForView(e: Entity) { return this.floors.get(this.entityFloor(e))?.arena ?? this.arena; }
  combatFloor(e: Entity) { return this.entityFloor(e); }
  override inheritActorResidence(target: Entity, source: Entity) {
    this.entityFloors.set(target, this.entityFloor(source));
    const travel = this.crossings.get(source);
    if (travel) this.crossings.set(target, { ...travel });
    this.crossings.delete(source);
  }
  /** Legacy floor controllers use local heights for props, doors and projectiles. */
  private localFloorStep = false;
  floorPurchaseHooks: FloorPurchaseHooks;
  lessonGains: Partial<Record<import('./meta/mods').ModKey, number>> = {};
  override readonly hordeLessons = new HordeLessons();
  private introducedSpecialists = new Set<number>();
  private purchaseInFlight = false;
  private roomHazardNext = new Map<string, number>();
  private entityFloors = new Map<Entity, number>();
  private unfilteredQuery: World<Components>['query'] | null = null;
  private allHostAccounting = false;
  constructor(o: HordeTowerOptions) {
    const { floorPurchaseHooks, ...options } = o;
    super({ ...options, arena: buildTowerFloor(0, o.seed ?? 1234, o.noHordeFirearms) });
    if (o.noHordeFirearms) this.hordeFieldPerks = new HordeFieldPerks();
    this.floorPurchaseHooks = floorPurchaseHooks ?? {};
    this.floors.set(0, this.newState(this.arena)); this.refreshContracts(); this.syncStairAccess();
    for (const c of this.companions) if (!c.human) c.order = 'explore';
    const team = this.teamValorOwners();
    const allowance = Math.floor(this.valor / team.length);
    for (const owner of team.slice(1)) { this.refundValor(allowance, owner); this.valor -= allowance; }
    this.updateScene();
  }
  get pressure() { return towerPressure(this.floor); }
  get floorState() { return this.floors.get(this.floor)!; }
  override incomingDamageMultiplier() { return this.pressure.damage; }
  override outgoingDamageMultiplier() { return this.pressure.damage; }
  override hitPlayer(...args: Parameters<Sim['hitPlayer']>): ReturnType<Sim['hitPlayer']> {
    const [from, , options] = args, source = from === null ? null : this.world.get(from, 'tf');
    if (!this.primaryInPlay || !options.projectile && source && Math.abs(source.y - this.playerTf.y) > 2.2) return 'dodged';
    return super.hitPlayer(...args);
  }
  override enemyRewardMultiplier() { return 1.5 * this.pressure.reward; }
  override legacyLibraryObjectives() { return this.floor === 0 && this.primaryInPlay && !this.stair?.entered; }
  /** Preserve all living host members in wave accounting, including another floor. */
  override aliveEnemies(): Entity[] {
    const includeAll = this.allHostAccounting || !this.unfilteredQuery;
    return this.world.stores.enemy.entities.filter(e => !this.world.get(e, 'actor')!.dead && (includeAll || (this.entityFloors.get(e) ?? this.floor) === this.floor));
  }
  override herdStragglers(_alive: number) { /* Pursuers use real routes until reached or defeated. */ }
  floorEnemyCount(floor: number) { return this.aliveEnemies().filter(e => (this.entityFloors.get(e) ?? this.floor) === floor).length; }
  entityFloor(e: Entity) { return this.entityFloors.get(e) ?? this.floor; }
  isEntityOnVisibleFloor(e: Entity) { return towerSceneFloors(this.arena).some(a => a.hordeFloor === this.entityFloor(e)); }
  override enemiesNear(x: number, z: number, r: number) {
    const local = this.localFloorStep ? 0 : this.floor * FLOOR_HEIGHT;
    const height = this.localFloorStep ? this.arena.terrainHeight?.(x, z) ?? local : local;
    const near = super.enemiesNear(x, z, r), tolerance = Math.max(2.2, r * .24);
    let count = 0;
    for (const e of near) {
      if (this.inLocalPlay(e) && Math.abs(this.world.get(e, 'tf')!.y - height) < tolerance) near[count++] = e;
    }
    near.length = count;
    return near;
  }
  override setSanctum(_open: boolean) { super.setSanctum(true); }
  private syncStairAccess() {
    this.flowTimer = 0;
    for (const state of this.floors.values()) {
      setTowerStairAccess(state.arena, this.unlocked);
      state.flowTimer = 0;
      this.pursuit.invalidate(state.arena.grid);
    }
  }
  useArena(arena: Arena) {
    this.arena = arena;
    this.flow = new FlowField(arena.grid); this.flowTimer = 0; this.flowCell = -1;
    this.interactables = [...arena.interactables, ...makeDoorInteractables(arena)];
    if (arena.hordeFloor !== undefined) {
      this.entityFloors.set(this.player.e, arena.hordeFloor);
      this.updateScene();
    }
  }
  wallDisplays(buyer = this.player) { return hordeWallDisplays(this, buyer); }
  /** Include this once when the client recomputes equipped gear/skill bonuses. */
  withFloorLessons(base: Mods): Mods {
    const next = { ...base, uniques: [...base.uniques] };
    for (const [key, value] of Object.entries(this.lessonGains)) next[key as keyof typeof this.lessonGains] += value!;
    return next;
  }
  newState(arena: Arena): FloorState { return { arena, claimed: new Set(), runes: new Set(), cycle: -1, contracts: [], trait: 0, clears: 0, metrics: { kills: 0, magic: 0, melee: 0, gun: 0, repairs: 0, vent: 0 }, routeDone: false, vented: new WeakSet(), pickups: [], runtime: null }; }
  award(label: string, xp: number, valor = 0) {
    this.bonusXp += Math.round(xp * this.pressure.reward);
    if (valor) { const t = this.navigationTarget(); this.awardTeamValor(valor, t.x, t.z); }
    this.emit({ t: 'message', text: `${label} · +${Math.round(xp * this.pressure.reward)} XP on match end${valor ? ` · treasure Valor` : ''}`, kind: 'big' });
  }
  override addValor(n: number, x: number, z: number, reason = '', owner?: RewardOwner) {
    const state = this.floors?.get(this.floor);
    super.addValor(n > 0 ? Math.round(n * 1.35 * this.pressure.reward * (state?.trait === 0 ? 1.2 : 1)) : n, x, z, reason, owner);
  }
  override spawnEnemy(id: EnemyId, x: number, z: number, o: Parameters<Sim['spawnEnemy']>[3] = {}) {
    const e = super.spawnEnemy(id, x, z, o), en = this.world.get(e, 'enemy')!, a = this.world.get(e, 'actor')!;
    this.entityFloors?.set(e, this.floor);
    if (!this.localFloorStep) { const t = this.world.get(e, 'tf')!; t.y += this.floor * FLOOR_HEIGHT; t.py += this.floor * FLOOR_HEIGHT; }
    if (o.specialist) {
      en.def.accent = floorDesign(this.floor).accent;
      if (!this.introducedSpecialists.has(this.floor)) {
        this.introducedSpecialists.add(this.floor);
        const specialist = HORDE_SPECIALISTS[o.specialist];
        this.emit({ t: 'message', kind: 'warn', text: `${specialist.name} · ${specialist.counter}` });
      }
    }
    if (this.round > 10 && !this.special && id !== 'masked_eight') {
      // Keep early waves and authored encounters at their established baselines.
      const healthScale = Math.pow(0.974, Math.min(100, this.round - 10));
      a.maxHp = a.hp = Math.max(1, Math.round(a.maxHp * healthScale));
      const depth = Math.max(0, this.pressure.distance - 1) / 3;
      en.dmg *= 1 - 0.18 * depth * Math.min(1, (this.round - 10) / 20);
    }
    const trait = this.floorState?.trait;
    if (trait === 1 || trait === 2) en.speed *= 1.12;
    if (trait === 2 && id !== 'masked_eight') { a.maxHp *= .8; a.hp *= .8; }
    return e;
  }
  protected override directorSpawnPosition(x: number, z: number, threshold: number, radius: number) {
    const grid = this.arena.grid;
    const goals = this.party().flatMap(e => this.pursuitGoal(e) ?? []).sort((a, b) => a.floors - b.floors);
    const hasRoute = (p: PursuitPoint) => goals.some(goal => Number.isFinite(this.pursuitDistance(p, goal, radius)));
    const point = { x, z };
    const valid = (p: PursuitPoint, index: number) => {
      if (!this.pursuit.canStand(grid, p, radius)) return false;
      const th = this.arena.thresholds[index];
      if (!th) return goals.every(({ point }) => Math.hypot(point.x - p.x, point.z - p.z) >= 4) && hasRoute(p);
      const inner = this.thresholdPoint(th.inner);
      return th.segments > 0 ? this.pursuit.breachConnects(grid, p, inner, radius, th.barricade) && hasRoute(inner) : hasRoute(p);
    };
    if (valid(point, threshold)) return { ...point, threshold };
    // Keep the authored breach when only spawn jitter put a large actor in a wall.
    const nearby = this.activeThresholds().sort((a, b) => {
      const distance = (i: number) => Math.hypot(this.arena.thresholds[i].spawn[0] - x, this.arena.thresholds[i].spawn[1] - z);
      return (a === threshold ? -1 : distance(a)) - (b === threshold ? -1 : distance(b));
    });
    for (const index of nearby) {
      const center = this.thresholdPoint(this.arena.thresholds[index].spawn);
      if (valid(center, index)) return { ...center, threshold: index };
    }
    // An open pocket near a living player is safer than sending a wave member
    // to an isolated alcove. The enemy is created here once, before it exists.
    const zones = new Set(this.zones.flatMap((_, i) => this.zoneHostile(i) ? [i] : []));
    for (const goal of goals) {
      const fallback = this.pursuit.spawnPoint(grid, goal.point, radius, this.time, goal.key, p => {
        if (p.z < STAIR.entry || !zones.has(grid.zoneAt(p.x, p.z))) return Infinity;
        let spacing = 2;
        for (const { point } of goals) {
          const dx = point.x - p.x, dz = point.z - p.z;
          if (Math.abs(dx) < spacing && Math.abs(dz) < spacing) spacing = Math.min(spacing, Math.hypot(dx, dz));
        }
        return spacing < 2 ? 30 * (2 - spacing) : grid.los(p.x, p.z, goal.point.x, goal.point.z, .05) ? 5 : 0;
      });
      if (fallback) return { ...fallback, threshold: -1 };
    }
  }
  override spawnPickup(...args: Parameters<Sim['spawnPickup']>) {
    super.spawnPickup(...args);
    const created = this.world.stores.pickup.entities.at(-1)!;
    this.entityFloors?.set(created, this.floor);
    if (!this.localFloorStep) {
      const e = this.world.stores.pickup.entities.at(-1)!;
      const t = this.world.get(e, 'tf')!; t.y += this.floor * FLOOR_HEIGHT; t.py += this.floor * FLOOR_HEIGHT;
    }
  }
  override killEnemy(e: Entity, source: string, kind: string, hit?: EnemyKillContext) {
    const a = this.world.get(e, 'actor'); if (!a || a.dead) return;
    const owner = this.damageOwners.get(e) ?? { hero: this.player.hero, companion: -1 };
    super.killEnemy(e, source, kind, hit);
    const t = this.world.get(e, 'tf');
    if (a.dead && t) this.spawnPickup('ammo', t.x, t.z, 1);
    this.bonusXp += Math.round(8 * this.pressure.reward);
    this.floorState.metrics.kills++;
    if (source === 'magic') this.floorState.metrics.magic++;
    if (source === 'melee') this.floorState.metrics.melee++;
    if (source === 'gun') this.floorState.metrics.gun++;
    if (this.lootRng.chance(.07 + (this.floorState.trait === 3 ? .05 : 0) + .01 * this.pressure.distance)) {
      const it = rollItem(this.lootRng, itemLevel(Math.max(1, this.round), this.opts.difficulty) + 2 * this.pressure.distance, { rank: this.opts.rank, hero: owner.hero });
      it.owner = owner.hero;
      if (this.onInventoryPickup) this.bankLoot(it, owner);
      else if (!this.onLootDrop?.(it, owner.companion, owner.profileId)) this.bankLoot(it);
    }
  }
  override startRound() {
    this.refreshContracts();
    super.startRound();
    const theme = waveTheme(this.round);
    if (theme) this.emit({ t: 'message', text: `${theme.name} · ${theme.response}`, kind: 'info' });
  }
  protected override directorComposition(round: number, faction: Faction) {
    const mix = super.directorComposition(round, faction), theme = waveTheme(round);
    return theme ? mix.map(([id, weight]): [EnemyId, number] => [id, weight * (theme.weights[id] ?? 1)]) : mix;
  }
  protected override directorSpecialist(round: number, faction: Faction) {
    const id = floorSpecialist(this.floor);
    if (!id || round < 2 || ENEMIES[HORDE_SPECIALISTS[id].base].faction !== faction) return undefined;
    if (this.aliveEnemies().some(e => this.entityFloor(e) === this.floor && this.world.get(e, 'enemy')?.hordeSpecialist)) return undefined;
    if (!this.introducedSpecialists.has(this.floor)) return id;
    // Only one signature threat can be active per floor, including its attack windup.
    return this.rng.chance(.35) ? id : undefined;
  }
  override stepDirector(dt: number) {
    this.allHostAccounting = true;
    try { super.stepDirector(dt); }
    finally { this.allHostAccounting = false; }
  }
  override endRound() {
    super.endRound();
    for (const floor of new Set(this.party().map(e => this.entityFloor(e)))) this.floors.get(floor)!.clears++;
    this.award(`${floorLabel(this.floor)} · wave cleared`, 100 * this.round);
    this.refreshContracts();
  }
  override skipIntermission() { if (!this.stair) super.skipIntermission(); }
  refreshContracts() {
    const state = this.floorState, cycle = Math.floor(this.stats.roundsSurvived / 3);
    if (state.cycle === cycle) return;
    // Incomplete tasks survive a visit; reroll only on the next 3-wave milestone.
    const rng = new Rng((this.opts.seed ^ ((this.floor + 5) * 73856093) ^ (cycle * 19349663)) >>> 0);
    const pool: Contract['kind'][] = ['kills', 'magic', 'melee', 'repairs'];
    state.contracts = [];
    for (let i = 0; i < 2; i++) {
      const kind = pool.splice(Math.floor(rng.next() * pool.length), 1)[0];
      state.contracts.push({ kind, target: kind === 'repairs' ? 5 : kind === 'kills' ? 18 + this.pressure.distance * 3 : 9 + this.pressure.distance * 2, start: state.metrics[kind], done: false });
    }
    state.trait = Math.floor(rng.next() * FLOOR_TRAITS.length); state.cycle = cycle;
  }
  contractProgress(c: Contract) { return Math.min(c.target, Math.max(0, this.floorState.metrics[c.kind] - c.start)); }
  nextWaveForecast() {
    const round = this.round + 1;
    const special = isBossRound(round) ? 'Masked Eight' : isSpecialRound(round) ? 'Hound Night' : '';
    const theme = waveTheme(round);
    return `Wave ${round} · ${special || theme?.name || (leadFaction(round) === 'orc' ? 'Orc warbands' : 'Servant host')}${!special && theme ? ` · ${theme.response}` : ''}`;
  }
  routeProgress(floor = this.floor) {
    const objective = hordeRouteObjective(floor);
    const floorState = this.floors.get(floor);
    return { ...objective, progress: Math.min(objective.target, floorState?.metrics[objective.metric] ?? 0), done: floorState?.routeDone ?? false };
  }
  private party() {
    return [
      ...(!this.playerActor.dead && this.player.state !== 'dead' && this.player.state !== 'down' ? [this.player.e] : []),
      ...this.companions.filter(c => !c.spectator && c.state === 'active').map(c => c.e),
    ];
  }
  private ensureFloor(floor: number) {
    let state = this.floors.get(floor);
    if (!state) {
      state = this.newState(buildTowerFloor(floor, this.opts.seed, !!this.hordeFieldPerks));
      this.floors.set(floor, state);
      setTowerStairAccess(state.arena, this.unlocked);
    }
    return state;
  }
  private updateScene() {
    const visible = new Set<number>();
    for (const e of [this.player.e, ...this.companions.filter(c => c.human && !c.spectator).map(c => c.e)]) {
      const floor = this.entityFloor(e);
      visible.add(floor);
      const travel = this.crossings.get(e);
      if (travel) { visible.add(travel.from); visible.add(travel.to); }
      else for (const adjacent of [floor - 1, floor + 1]) if (this.unlocked.has(adjacent)) visible.add(adjacent);
    }
    const floors = [...visible].sort((a, b) => a - b);
    this.sceneRevision = floors.join(',');
    this.arena.hordeScene = floors.map(floor => this.ensureFloor(floor).arena);
  }
  stairBalance(to: number) { return this.unlocked.has(to) ? 0 : stairCost(to) - (this.gateContributions.get(to) ?? 0); }
  stairDenial(to: number, _walking = false, e = this.player.e): string | null {
    const from = this.entityFloor(e), t = this.world.get(e, 'tf'), a = this.world.get(e, 'actor');
    if (!Number.isInteger(to) || Math.abs(to) > 4 || Math.abs(to - from) !== 1) return 'That floor is not adjacent.';
    if (this.crossings.get(e)?.entered || this.phase === 'over') return 'Finish the current stair crossing first.';
    if (!this.unlocked.has(to) && this.stats.roundsSurvived < stairRound(to)) return `Clear round ${stairRound(to)} before unlocking this floor.`;
    if (e === this.player.e && this.fontChannel && this.player.state === 'font') return 'Finish tempering, or release Interact to cancel it, before taking the stairs.';
    if (!t || !a || a.dead || !this.party().includes(e)) return 'Stand on the stair landing before opening the gate.';
    return null;
  }
  beginStair(to: number, walking = false, e = this.player.e): boolean {
    const from = this.entityFloor(e), t = this.world.get(e, 'tf');
    const entry = this.floors.get(from)?.arena.interactables.find(i => i.ref === (to > from ? 'up' : 'down'));
    if (!t || !entry || Math.hypot(entry.x - t.x, entry.z - t.z) > (walking ? 5 : entry.radius + .1)) return false;
    const denied = this.stairDenial(to, walking, e);
    if (denied) { this.emit({ t: 'denied', reason: denied }); return false; }
    if (!this.unlocked.has(to)) {
      const companion = this.companions.find(c => c.e === e);
      const owner = companion ? this.rewardOwner(companion.hero, companion.slot, companion.human ? companion.rewardProfile ?? null : null) : this.rewardOwner();
      const remainder = stairCost(to) - (this.gateContributions.get(to) ?? 0);
      if (!this.spend(remainder, owner)) return false;
      this.gateContributions.delete(to);
      this.unlocked.add(to);
      this.ensureFloor(to);
      this.syncStairAccess();
    }
    this.crossings.set(e, { from, to, progress: 0, entered: false });
    this.updateScene();
    return true;
  }
  // Each flight belongs to its lower floor, including when entered from above.
  private advanceCrossings(actors: Entity[]) {
    for (const e of actors) {
      const t = this.world.get(e, 'tf')!, a = this.world.get(e, 'actor')!;
      if (a.dead) { this.crossings.delete(e); continue; }
      const prior = this.crossings.get(e);
      if (prior?.entered) {
        prior.progress = stairProgress(prior.from, prior.to, t.x, t.z);
        if (t.z < STAIR.entry) continue;
        const lower = Math.min(prior.from, prior.to);
        this.land(e, t.x > 0 ? lower : lower + 1);
        continue;
      }
      if (t.z >= STAIR.entry || Math.abs(Math.abs(t.x) - STAIR.x) >= STAIR.halfWidth) {
        if (prior && t.z > STAIR.landing + 3) this.crossings.delete(e);
        continue;
      }
      const from = this.entityFloor(e), to = from + (t.x > 0 ? 1 : -1);
      if (!this.unlocked.has(to)) {
        t.z = STAIR.entry + a.radius; t.y = from * FLOOR_HEIGHT; t.vz = 0;
        continue;
      }
      const lower = Math.min(from, to);
      this.releaseCrossingToken(e);
      this.crossings.set(e, { from, to, entered: true, progress: stairProgress(from, to, t.x, t.z) });
      this.entityFloors.set(e, lower);
      t.y = stairHeight(lower, t.x, t.z);
      this.paths.delete(e);
    }
  }
  private releaseCrossingToken(e: Entity) {
    const enemy = this.world.get(e, 'enemy');
    if (!enemy) return;
    const floor = this.entityFloor(e);
    const tokens = floor === this.floor ? this.tokens : this.floors.get(floor)?.runtime?.tokens;
    tokens?.melee.delete(e); tokens?.ranged.delete(e);
    enemy.token = 0; enemy.tgtT = 0;
  }
  private land(e: Entity, target: number) {
    const from = this.crossings.get(e)?.from;
    this.releaseCrossingToken(e);
    this.crossings.delete(e); this.paths.delete(e);
    const t = this.world.get(e, 'tf')!;
    t.y = target * FLOOR_HEIGHT;
    this.entityFloors.set(e, target);
    const companion = this.companions.find(c => c.e === e);
    const player = e === this.player.e ? this.player : companion?.human ? companion.nativeCaster : undefined;
    if (player) {
      player.lockTarget = -1; player.interactTarget = null; player.interactT = 0;
      if (!this.discovered.has(target)) {
        this.discovered.add(target);
        this.bonusXp += Math.round(180 * towerPressure(target).reward);
        const owner = this.ownerForPlayer(player);
        const fromFloor = this.floor;
        this.inFloor(target);
        this.addValor(200, t.x, t.z, '', owner);
        this.inFloor(fromFloor);
        this.emit({ t: 'message', text: `Discovered ${floorLabel(target)}`, kind: 'big' });
      }
      if (target !== from) this.emit({ t: 'message', text: `${floorLabel(target)} · ${towerPressure(target).label} · Both sides deal ×${towerPressure(target).damage} damage`, kind: 'info' });
    }
  }
  finishStair(cancel = false) {
    const e = this.player.e, travel = this.stair;
    if (travel && this.playerTf.z >= STAIR.entry && (cancel || travel.entered)) this.land(e, cancel ? travel.from : travel.to);
  }
  override inLocalPlay(e: Entity) { return !this.localFloorStep || this.entityFloor(e) === this.floor; }
  override navigationTarget() {
    if (this.primaryInPlay && this.player.state !== 'down' && this.player.state !== 'dead') return this.playerTf;
    const local = this.companions.find(c => targetable(this, c));
    if (local) return this.world.get(local.e, 'tf')!;
    const target = this.party()[0];
    return this.stairMouth(Math.sign(this.entityFloor(target ?? this.player.e) - this.floor));
  }
  private stairMouth(dir: number) { return { x: dir >= 0 ? STAIR.x : -STAIR.x, z: STAIR.entry - 1 }; }
  private thresholdPoint([x, z]: readonly [number, number]): PursuitPoint { return { x, z }; }
  private pursuitGoal(actor: Entity): PursuitGoal | undefined {
    const point = this.world.get(actor, 'tf');
    if (!point) return;
    const to = this.entityFloor(actor), dir = Math.sign(to - this.floor);
    for (let floor = this.floor + dir; dir && floor !== to + dir; floor += dir) if (!this.unlocked.has(floor)) return;
    return { point: dir ? this.stairMouth(dir) : point, key: dir ? `stairs:${dir}` : `actor:${actor}`, floors: Math.abs(to - this.floor) };
  }
  /** Prime the two common sizes before the first wave. Expire the time
   * allowance immediately so the first actual target change still wins. */
  prepareOpeningRoutes() {
    const goal = this.pursuitGoal(this.player.e);
    if (!goal) return;
    for (const radius of [.5, .6]) {
      this.pursuit.distance(this.arena.grid, goal.point, goal.point, radius, this.time - 1, goal.key);
    }
  }
  private pursuitDistance(from: PursuitPoint, goal: PursuitGoal, radius: number) {
    return this.pursuit.distance(this.arena.grid, from, goal.point, radius, this.time, goal.key);
  }
  private travelPoint(e: Entity, to: number) {
    const t = this.world.get(e, 'tf')!, path = this.crossings.get(e);
    if (path?.entered) {
      const lower = Math.min(path.from, path.to), upper = to > lower;
      const from = upper ? lower : lower + 1, destination = upper ? lower + 1 : lower;
      const progress = stairProgress(from, destination, t.x, t.z);
      return progress >= 67 ? { x: upper ? -STAIR.x : STAIR.x, z: STAIR.landing } : stairPoint(from, destination, progress + 2.2);
    }
    return this.routeTo(e, this.stairMouth(Math.sign(to - this.floor)), .65);
  }
  private routeTo(e: Entity, goal: { x: number; z: number }, radius: number) {
    const t = this.world.get(e, 'tf')!;
    if (this.arena.grid.los(t.x, t.z, goal.x, goal.z)) return goal;
    let route = this.paths.get(e);
    if (!route || route.expires < this.time || Math.hypot(route.goalX - goal.x, route.goalZ - goal.z) > 1) {
      const a = this.world.get(e, 'actor')!;
      route = { goalX: goal.x, goalZ: goal.z, expires: this.time + 1, path: findObjectiveRoute(this.arena.grid, t, { ...goal, radius }, a.radius) };
      this.paths.set(e, route);
    }
    while (route.path.length && Math.hypot(route.path[0].x - t.x, route.path[0].z - t.z) < .6) route.path.shift();
    return route.path[0] ?? goal;
  }
  private choosePursuit(e: Entity) {
    const candidates = this.party().filter(actor => {
      const c = this.companions.find(companion => companion.e === actor);
      return !c || c.stealthT <= 0;
    });
    if (!candidates.length) { this.pursued.delete(e); return; }
    // A sole party member wins even with an unreachable route (the enemy
    // then looks for a breach). Avoid building a field just to rank one actor.
    if (candidates.length === 1) {
      const actor = candidates[0];
      if (!this.pursuitGoal(actor)) { this.pursued.delete(e); return; }
      this.pursued.set(e, actor);
      return actor;
    }
    const from = this.world.get(e, 'tf')!, radius = this.world.get(e, 'actor')!.radius;
    const sticky = this.pursued.get(e);
    const stair = this.crossings.get(e);
    let best: { actor: Entity; cost: number; air: number } | undefined;
    let previousCost: number | undefined;
    for (const actor of candidates) {
      const goal = this.pursuitGoal(actor);
      if (!goal) continue;
      const air = Math.hypot(goal.point.x - from.x, goal.point.z - from.z);
      const cost = air + this.pursuitDistance(from, goal, radius) * .2 + 68 * goal.floors;
      if (!best || cost < best.cost || cost === best.cost && air < best.air) best = { actor, cost, air };
      if (actor === sticky) previousCost = cost;
    }
    if (!best) { this.pursued.delete(e); return; }
    const keeping = previousCost !== undefined && (previousCost < best.cost + 12 || stair?.entered || !Number.isFinite(best.cost));
    const target = keeping && sticky !== undefined ? sticky : best.actor;
    this.pursued.set(e, target);
    return target;
  }
  override preferredEnemyTarget(e: Entity) {
    const target = this.choosePursuit(e);
    return target !== undefined && this.inLocalPlay(target) ? target : undefined;
  }
  override enemyTravelTarget(e: Entity) {
    const target = this.pursued.get(e) ?? this.choosePursuit(e);
    if (target === undefined) return;
    const t = this.world.get(e, 'tf')!, to = this.entityFloor(target), goal = this.pursuitGoal(target);
    const radius = this.world.get(e, 'actor')!.radius, enemy = this.world.get(e, 'enemy')!;
    const grid = this.arena.grid;
    if (!goal) return t;
    if (this.crossings.get(e)?.entered && !this.crossings.get(target)?.entered) return this.travelPoint(e, to);
    const inReach = !goal.floors && Math.hypot(t.x - goal.point.x, t.z - goal.point.z) <= (enemy.def.range ?? enemy.def.reach);
    if (inReach) {
      // Attacking only requires sight. No need to sample a walkable path.
      if (grid.los(t.x, t.z, goal.point.x, goal.point.z, .05)) return;
    } else if (this.pursuit.straight(grid, t, goal.point, radius)) return goal.floors ? goal.point : undefined;
    return this.pursuit.waypoint(grid, t, goal.point, radius, this.time, goal.key) ?? this.waitOrBreach(e, goal, radius);
  }
  private waitOrBreach(e: Entity, goal: PursuitGoal, radius: number) {
    const t = this.world.get(e, 'tf')!, enemy = this.world.get(e, 'enemy')!;
    const grid = this.arena.grid;
    let plan = this.breachPlans.get(enemy);
    if (!plan || this.time >= plan.until || plan.floor !== this.floor || plan.target !== goal.key) {
      let best = Infinity;
      plan = { floor: this.floor, target: goal.key, until: this.time + .6 };
      for (const [index, th] of this.arena.thresholds.entries()) {
        if (!th.segments) continue;
        const outside = this.thresholdPoint(th.spawn), inside = this.thresholdPoint(th.inner);
        // A repaired breach can divide a previously connected pair in either direction.
        for (const [approach, exit] of [[outside, inside], [inside, outside]] as const) {
          const remaining = this.pursuitDistance(exit, goal, radius);
          if (!Number.isFinite(remaining)) continue;
          const distance = this.pursuit.distance(grid, approach, t, radius, this.time, `escape:${e}`);
          if (distance + remaining >= best || !this.pursuit.breachConnects(grid, approach, exit, radius, th.barricade)) continue;
          best = distance + remaining;
          plan.approach = approach; plan.index = index;
        }
      }
      this.breachPlans.set(enemy, plan);
    }
    const { approach, index } = plan;
    if (!approach || index === undefined || !this.arena.thresholds[index]?.segments) return t;
    if (Math.hypot(approach.x - t.x, approach.z - t.z) < .55) {
      enemy.threshold = index; enemy.state = 'breach'; enemy.t = .4;
      return t;
    }
    return this.pursuit.waypoint(grid, t, approach, radius, this.time, `breach:${index}:${approach.x}:${approach.z}`) ?? t;
  }
  override openDoor(index: number) {
    const opened = !this.arena.doors[index].open;
    super.openDoor(index);
    if (opened) this.pursuit.invalidate(this.arena.grid);
  }
  override canRepairBarricade(index: number) {
    const [x0, z0, x1, z1] = this.arena.thresholds[index].barricade;
    return !this.aliveEnemies().some(e => {
      if (this.entityFloor(e) !== this.floor) return false;
      const t = this.world.get(e, 'tf')!, a = this.world.get(e, 'actor')!;
      return Math.abs(t.y - (this.localFloorStep ? 0 : this.floor * FLOOR_HEIGHT)) < 2
        && t.x + a.radius > x0 && t.x - a.radius < x1 && t.z + a.radius > z0 && t.z - a.radius < z1;
    });
  }
  override setBarricade(index: number, segments: number) {
    const changed = super.setBarricade(index, segments);
    if (changed) this.pursuit.invalidate(this.arena.grid, this.arena.thresholds[index].barricade);
    return changed;
  }
  override companionTravelTarget(c: Companion) {
    if (c.order !== 'follow' && c.order !== 'regroup' && c.order !== 'explore') return;
    const playerFloor = this.entityFloor(this.player.e), t = this.world.get(c.e, 'tf')!;
    if (c.order !== 'explore') {
      const travel = this.stair;
      if (travel?.entered && this.onStairs(c.e) && playerFloor === this.floor) return this.routeTo(c.e, this.playerTf, 2);
      if (this.onStairs(c.e) || playerFloor !== this.floor) return this.travelPoint(c.e, playerFloor);
      return Math.hypot(this.playerTf.x - t.x, this.playerTf.z - t.z) > 5 ? this.routeTo(c.e, this.playerTf, 2) : undefined;
    }
    const owner = this.rewardOwner(c.hero, c.slot, null), balance = this.valorFor(owner);
    let plan = this.companionGoals.get(c.e);
    if (!plan || plan.until < this.time) {
      const choices = [this.floor - 1, this.floor + 1].filter(floor => this.unlocked.has(floor));
      const next = choices.find(floor => floor !== playerFloor) ?? choices[0] ?? this.floor;
      plan = { floor: next, until: this.time + 21 + c.slot * 5, shopWave: plan?.shopWave ?? -1 };
      this.companionGoals.set(c.e, plan);
    }
    if (this.onStairs(c.e)) return this.travelPoint(c.e, plan.floor);
    if (this.phase === 'intermission' && this.stats.roundsSurvived > 0 && plan.shopWave !== this.round) {
      const level = c.hordeTraining ?? 0, cost = 675 + 475 * level;
      const vendor = this.interactables.find(i => i.ref === 'vendor');
      if (level < 2 && balance >= cost && vendor) {
        if (Math.hypot(t.x - vendor.x, t.z - vendor.z) > vendor.radius) return this.routeTo(c.e, vendor, 1.8);
        if (this.spend(cost, owner)) {
          c.hordeTraining = level + 1; plan.shopWave = this.round;
          this.emit({ t: 'message', text: `${HEROES[c.hero].name} trained for ${cost} of their own Valor`, kind: 'info' });
          return;
        }
      }
      if (this.hordeFieldPerks) {
        const key = this.valorPool(owner);
        const shop = this.interactables.flatMap(it => {
          const perk = fieldPerkForRef(it.ref);
          return perk && perk.id !== 'stamina' && perk.id !== 'parry' && !this.hordeFieldPerks!.bonus(key, perk.id)
            && perk.cost <= balance && this.zoneOpen(this.zoneIndex(it.zone)) ? [{ it, perk }] : [];
        }).sort((a, b) => a.perk.cost - b.perk.cost)[0];
        if (shop) {
          if (Math.hypot(t.x - shop.it.x, t.z - shop.it.z) > shop.it.radius) return this.routeTo(c.e, shop.it, 1.8);
          if (this.purchaseFieldPerk(shop.it, this.floor, c.e, owner)) { plan.shopWave = this.round; return; }
        }
      }
    }
    if (this.phase === 'intermission' && plan.shopWave !== this.round && c.independentDoors !== false) {
      const door = this.arena.doors.flatMap((d, index) => !d.open && !d.auto && !d.requires && d.cost <= balance
        && this.zoneOpen(this.zoneIndex(d.zones[0])) ? [{ d, index }] : [])
        .sort((a, b) => a.d.cost - b.d.cost)[0];
      if (door) {
        const it = this.interactables.find(i => i.kind === 'door' && i.ref === String(door.index));
        if (it && Math.hypot(t.x - it.x, t.z - it.z) <= it.radius) {
          if (this.spend(door.d.cost, owner)) {
            this.openDoor(door.index); plan.shopWave = this.round;
            this.emit({ t: 'message', text: `${HEROES[c.hero].name} opened ${door.d.name} with ${door.d.cost} of their own Valor`, kind: 'info' });
          }
        } else if (it) return this.routeTo(c.e, it, 1.8);
      }
    }
    if (plan.floor !== this.floor) return this.travelPoint(c.e, plan.floor);
    const open = this.zones.filter(z => this.zoneOpen(this.zoneIndex(z.id)));
    const room = open[Math.floor(this.time / 9 + c.slot) % open.length];
    if (room) return this.routeTo(c.e, { x: (room.rect[0] + room.rect[2]) / 2, z: (room.rect[1] + room.rect[3]) / 2 }, 1.5);
  }
  override step(dt: number, cmd = emptyCommand(), humanCmd = emptyCommand()) {
    if (dt <= 0 || this.phase === 'over') return;
    this.trackFloorEntities();
    if (!this.companions.some(c => c.human && c.state === 'active' && c.nativeCaster)) this.guestPrompt = null;
    const sdt = this.beginStep(dt, cmd, humanCmd);
    if (!sdt) return;
    const primaryFloor = this.entityFloor(this.player.e);
    const humanFloors = [...new Set([primaryFloor, ...this.companions.filter(c => c.human && targetable(this, c)).map(c => this.entityFloor(c.e))])];
    const directorFloor = humanFloors[this.spawned % humanFloors.length];
    const active = new Set([directorFloor, ...this.entityFloors.values()]);
    try {
      for (const floor of active) this.runFloorFrame(floor, sdt, cmd, humanCmd, floor === directorFloor);
    } finally {
      // Both cameras provide world-space commands, even if a floor update
      // aborts after temporarily converting their eye heights to local space.
      this.cmd = cmd; this.humanCmd = humanCmd;
      this.inFloor(primaryFloor);
    }
    this.finishStep();
    const moving = [this.player.e, ...this.companions.filter(c => !c.spectator).map(c => c.e), ...this.world.query('enemy')];
    this.advanceCrossings(moving);
    this.inFloor(this.entityFloor(this.player.e));
    this.updateScene();
    this.rebuildHash();
    if (this.promptId && this.promptCost > 0 && !this.promptText.includes(`${this.promptCost} Valor`)) this.promptText += ` · ${valorPriceText(this.promptCost, this.valor)}`;
  }
  private trackFloorEntities(floor = this.floor) {
    for (const e of [this.player.e, ...this.companions.map(c => c.e), ...this.world.query('enemy'), ...this.world.query('proj'), ...this.world.query('pickup')])
      if (!this.entityFloors.has(e)) this.entityFloors.set(e, floor);
    for (const e of this.entityFloors.keys()) if (!this.world.isAlive(e)) {
      this.entityFloors.delete(e); this.crossings.delete(e); this.paths.delete(e); this.pursued.delete(e); this.companionGoals.delete(e);
    }
  }
  private inFloor(floor: number) {
    if (this.arena === this.floors.get(floor)?.arena) return;
    const old = this.floorState;
    old.runtime = { catalogue: this.catalogue, trapCd: this.trapCd, recordCd: this.recordCd, secret: this.secret, setPiece: this.setPiece, hazards: this.hazards, tether: this.tether, fireFront: this.fireFront, revealLine: this.revealLine, tokens: this.tokens };
    old.flow = this.flow; old.flowTimer = this.flowTimer; old.flowCell = this.flowCell;
    old.interactables = this.interactables;
    const state = this.ensureFloor(floor);
    this.floor = floor; this.arena = state.arena;
    this.flow = state.flow ??= new FlowField(state.arena.grid);
    this.flowTimer = state.flowTimer ?? 0; this.flowCell = state.flowCell ?? -1;
    this.interactables = state.interactables ??= [...state.arena.interactables, ...makeDoorInteractables(state.arena)];
    Object.assign(this, state.runtime ?? { catalogue: { state: 'idle', t: 0, weapon: '', desk: 'catalogue_1', uses: 0, paid: 0, owner: undefined }, trapCd: {}, recordCd: {}, secret: newSecretState(), setPiece: newSetPiece(), hazards: [], tether: null, fireFront: null, revealLine: null, tokens: { melee: new Set(), ranged: new Set() } });
  }
  private runFloorFrame(floor: number, dt: number, cmd: PlayerCommand, humanCmd: PlayerCommand, direct: boolean) {
    this.inFloor(floor);
    this.refreshContracts();
    const repairs = this.stats.repairs, arena = this.arena, terrain = arena.terrainHeight;
    const height = floor * FLOOR_HEIGHT, eventStart = this.events.length;
    const local = (command: PlayerCommand) => height ? { ...command, eyeY: command.eyeY - height } : command;
    this.cmd = local(cmd); this.humanCmd = local(humanCmd);
    const query = this.world.query;
    this.unfilteredQuery = query; this.localFloorStep = true;
    this.world.query = (...keys) => query.call(this.world, ...keys).filter(e => this.entityFloors.get(e) === undefined || this.inLocalPlay(e));
    const hasUpper = this.unlocked.has(floor + 1);
    const collide = arena.grid.collide;
    arena.grid.collide = (x, z, radius, out, maxH) => collide.call(arena.grid, x, z, radius, out, z < STAIR.entry ? .05 : maxH);
    arena.terrainHeight = (x, z) => z < STAIR.entry && hasUpper ? stairHeight(floor, x, z) - height : 0;
    // The upper mouth of this flight is part of this collision context while a stair is active.
    if (hasUpper) arena.grid.fill(-11, -27, -5, -26, i => { arena.grid.solid[i] = 0; arena.grid.navCost[i] = 1; });
    if (height !== 0) for (const e of this.world.query('tf')) { const t = this.world.get(e, 'tf')!; t.y -= height; t.py -= height; }
    try {
      if (direct) this.stepDirector(dt);
      this.stepLocal(dt);
      this.stepRoomHazards(dt);
      this.trackFloorEntities(floor);
    } finally {
      if (height !== 0) for (const e of this.world.query('tf')) { const t = this.world.get(e, 'tf')!; t.y += height; t.py += height; }
      this.world.query = query; this.unfilteredQuery = null; this.localFloorStep = false;
      arena.terrainHeight = terrain;
      arena.grid.collide = collide;
      setTowerStairAccess(arena, this.unlocked);
      for (const event of this.events.slice(eventStart)) {
        if ('y' in event && typeof event.y === 'number') event.y += height;
        if (event.t === 'shot') {
          event.oy += height; event.ey += height;
          if (event.muzzle) event.muzzle[1] += height;
          for (const pellet of event.extraPellets ?? []) pellet.y += height;
        }
      }
    }
    this.floorState.metrics.repairs += Math.max(0, this.stats.repairs - repairs);
    for (const c of this.floorState.contracts) if (!c.done && this.contractProgress(c) >= c.target) {
      c.done = true;
      this.stats.contractsCompleted++;
      this.award(`${CONTRACT_NAMES[c.kind]} complete`, 220 + 40 * this.pressure.distance, 300);
      this.bankLoot(rollItem(this.lootRng, itemLevel(Math.max(1, this.round), this.opts.difficulty), { rank: this.opts.rank, hero: this.player.hero, min: 'uncommon' }));
    }
    this.completeRouteObjective();
  }
  private completeRouteObjective() {
    if (this.outcome) return;
    const route = this.routeProgress();
    if (route.done || route.progress < route.target) return;
    this.floorState.routeDone = true;
    this.stats.contractsCompleted++;
    this.award(route.reward.split(' · ')[0], route.xp, route.valor);
    if (route.supply) this.spawnPickup(route.supply, this.playerTf.x, this.playerTf.z, route.supply === 'health' ? 35 : 0);
  }
  private stepRoomHazards(dt: number) {
    if (this.phase !== 'combat') return;
    for (const h of this.arena.hordeHazards ?? []) if (this.zoneOpen(this.zoneIndex(h.zone)) && roomHazardPhase(h, this.time) === 'active') {
      const pulse = (e: Entity) => {
        const id = `${h.id}:${e}`;
        if ((this.roomHazardNext.get(id) ?? -Infinity) > this.time) return false;
        this.roomHazardNext.set(id, this.time + 1); return true;
      };
      if (this.primaryInPlay && Math.hypot(this.playerTf.x - h.x, this.playerTf.z - h.z) < h.radius && this.player.iframes <= 0 && !this.opts.godMode && pulse(this.player.e)) this.hitPlayer(null, h.damage, { fromX: h.x, fromZ: h.z, unblockable: true });
      for (const c of this.companions) {
        const t = this.world.get(c.e, 'tf')!;
        if (this.inLocalPlay(c.e) && c.state === 'active' && c.invulnT <= 0 && c.dodgeT <= 0 && Math.hypot(t.x - h.x, t.z - h.z) < h.radius && pulse(c.e)) hitCompanion(this, c, h.damage, h.x, h.z, 0);
      }
      if (this.floor === -3) this.ventEnemies(h);
    }
    this.completeRouteObjective();
  }
  private ventEnemies(h: { x: number; z: number; radius: number }) {
    const state = this.floorState;
    for (const e of this.aliveEnemies()) {
      if (this.entityFloor(e) !== this.floor) continue;
      const en = this.world.get(e, 'enemy')!, tf = this.world.get(e, 'tf')!;
      if (state.vented.has(en) || en.def.id === 'masked_eight' || Math.hypot(tf.x - h.x, tf.z - h.z) >= h.radius) continue;
      state.vented.add(en); state.metrics.vent++;
      const actor = this.world.get(e, 'actor')!;
      actor.stun = Math.max(actor.stun, .75);
      if (en.state !== 'knockdown') { en.t = en.state === 'stagger' ? Math.max(en.t, .65) : .65; en.state = 'stagger'; }
      this.releaseTokens(e);
    }
  }
  describeFloorOfferComparison(offer: HordeOffer) { return this.floorPurchaseHooks.describeComparison?.(offer, liveShopContext(this)); }
  signatureLessonQuote(floor: number, owner?: RewardOwner) {
    const id = lessonOnFloor(floor);
    if (!id) return null;
    const lesson = HORDE_LESSONS[id], key = this.valorPool(owner);
    const learned = this.hordeLessons.learned(key, id), active = this.hordeLessons.has(key, id);
    const replaces = learned ? undefined : this.hordeLessons.replacement(key);
    const reason = active ? 'Active this run' : learned ? 'Replaced this run' : !this.floors.get(floor)?.clears
      ? 'Clear one wave on this floor first' : this.phase !== 'intermission' ? 'Buy between waves' : '';
    const description = `${lesson.description} Run only.${replaces ? ` Replaces ${HORDE_LESSONS[replaces].name} for this run.` : ''}`;
    return { id, name: lesson.name, cost: lesson.cost, description, learned, active, replaces, reason };
  }
  purchaseSignatureLesson(floor: number, owner?: RewardOwner, replaces?: HordeLessonId) {
    const quote = this.signatureLessonQuote(floor, owner);
    if (floor !== this.floor || !quote || quote.reason || quote.replaces !== replaces || !this.spend(quote.cost, owner)) return false;
    if (!this.hordeLessons.learn(this.valorPool(owner), quote.id, replaces)) {
      this.refundValor(quote.cost, owner);
      return false;
    }
    this.emit({ t: 'purchase', what: quote.name, cost: quote.cost });
    return true;
  }
  signatureLessonPrompt(it: Interactable, owner?: RewardOwner) {
    const floor = this.floor, quote = this.signatureLessonQuote(floor, owner);
    if (!quote) return null;
    const cost = quote.cost;
    const text = `${quote.name} · ${quote.description} · ${valorPriceText(cost, this.valorFor(owner))}${quote.reason ? ` · ${quote.reason}` : ''}`;
    return { id: `${it.id}:${quote.id}:${quote.replaces ?? 'free-slot'}`, text, cost, hold: !quote.reason, run: () => {
      if (quote.reason) this.emit({ t: 'denied', reason: quote.reason });
      else this.purchaseSignatureLesson(floor, owner, quote.replaces);
    } };
  }
  itemCapacityDenial(request: FloorPurchaseRequest): string | null {
    if (!this.floorPurchaseHooks.receiveItem && this.pack.length >= this.packMax) return 'Inventory full: make space or use the bank before buying.';
    const allowed = this.floorPurchaseHooks.canReceiveItem?.(request);
    return allowed === false ? 'Inventory full: make space or use the bank before buying.' : typeof allowed === 'string' ? allowed : null;
  }
  lessonEffect(offer: HordeOffer) {
    const a = offer.affixes[0];
    return { id: a.id, v: Math.max(0, Math.min(a.v, (offer.cap ?? a.v) - (this.lessonGains[a.id] ?? 0))) };
  }
  /** Reserve Valor once; roll back the raw reservation on rejected insertion.
   * The guard covers callback re-entry and a capacity change after prompt creation. */
  private transactItem(request: FloorPurchaseRequest, make: () => Item, commit: () => void): boolean {
    if (this.purchaseInFlight) return false;
    this.purchaseInFlight = true;
    let reserved = false, accepted = false;
    try {
      const primary = !request.owner || request.owner.companion < 0;
      const denial = primary ? this.itemCapacityDenial(request) : null;
      if (denial) { this.emit({ t: 'denied', reason: denial }); return false; }
      if (!this.spend(request.cost, request.owner)) return false;
      reserved = true;
      const item = make();
      if (primary && this.floorPurchaseHooks.receiveItem) {
        if (!this.floorPurchaseHooks.receiveItem(item, request)) { this.emit({ t: 'denied', reason: 'Inventory rejected the item; Valor was returned.' }); return false; }
        // Parent may use this event for feedback, but delivery already happened.
        this.emit({ t: 'loot', name: item.name, rarity: item.rarity });
      } else if (this.onInventoryPickup) {
        // Use the central typed result directly. bankLoot's ordinary-drop
        // rejection path creates ground gear, which would create free stock
        // if a rejected paid item were refunded and left purchasable again.
        const result = this.onInventoryPickup(item, request.owner ?? { hero: request.hero, companion: -1, profileId: this.primaryProfileId }, 'purchase');
        if (result !== 'accepted') { this.emit({ t: 'denied', reason: 'Carry rejected the item; purchase unchanged.' }); return false; }
        this.emit({ t: 'loot', name: item.name, rarity: item.rarity });
      } else this.bankLoot(item, request.owner);
      accepted = true; commit();
      try { if (primary) this.floorPurchaseHooks.onItemCommitted?.(item, request); }
      catch { this.emit({ t: 'message', text: 'Item received; inventory persistence needs retry.', kind: 'warn' }); }
      return true;
    } catch (error) {
      this.emit({ t: 'denied', reason: `Item delivery failed; purchase unchanged: ${error instanceof Error ? error.message : 'inventory error'}` }); return false;
    } finally {
      if (reserved && !accepted) this.refundValor(request.cost, request.owner);
      this.purchaseInFlight = false;
    }
  }
  purchaseFloorOffer(id: string, buyer = this.player): boolean {
    const owner = this.ownerForPlayer(buyer);
    const offer = floorOffer(this.floor, id), state = this.floorState;
    const it = this.interactables.find(i => i.id === id || i.ref === 'stock' && offer?.zone === 'gallery');
    if (!offer || !it || this.purchaseInFlight || state.claimed.has(it.id) || !state.clears || this.onStairs(buyer.e) || this.phase !== 'intermission' || !this.zoneOpen(this.zoneIndex(offer.zone))) return false;
    const commit = () => { state.claimed.add(it.id); it.active = false; this.emit({ t: 'purchase', what: offer.name, cost: offer.cost }); };
    if (offer.kind === 'lesson') {
      const effect = this.lessonEffect(offer);
      const guest = buyer === this.player ? undefined : this.companions.find(c => c.e === buyer.e)?.combatOptions;
      if (buyer !== this.player && !guest?.persistentBonus || effect.v <= 0 || !this.spend(offer.cost, owner)) return false;
      if (guest?.persistentBonus) guest.persistentBonus[effect.id] += effect.v;
      else {
        this.lessonGains[effect.id] = (this.lessonGains[effect.id] ?? 0) + effect.v;
        this.opts.persistentBonus[effect.id] += effect.v;
      }
      commit(); return true;
    }
    const request = { floor: this.floor, id: it.id, cost: offer.cost, hero: buyer.hero, owner, offer };
    return this.transactItem(request, () => makeFloorItem(offer, buyer.hero), commit);
  }
  private purchaseFirearmUpgrade(buyer: Player, floor: number, expected: Spoil, tier: number) {
    const station = this.interactables.find(it => it.id === FIREARM_STATION_ID);
    const transform = this.world.get(buyer.e, 'tf');
    const companion = this.companions.find(c => c.nativeCaster === buyer);
    if (this.hordeFieldPerks || this.firearmUpgradeInFlight || station?.ref !== FIREARM_STATION_REF || !transform || this.floor !== floor || this.entityFloor(buyer.e) !== floor
      || this.phase === 'over' || this.onStairs(buyer.e) || !this.party().includes(buyer.e)
      || buyer !== this.player && (!companion || !companion.human && !!companion.rewardProfile)
      || Math.hypot(transform.x - station.x, transform.z - station.z) > station.radius) return;
    const quote = firearmUpgradeQuote(buyer);
    if (!quote.weapon || quote.weapon !== expected || quote.tier !== tier) return;
    const owner = this.ownerForPlayer(buyer), before = { ...quote.weapon.gun };
    if (!this.spend(quote.cost, owner)) return;

    this.firearmUpgradeInFlight = true;
    let committed = false;
    try {
      applyFirearmUpgrade(this, buyer, quote);
      const persistentBuyer = buyer === this.player || companion?.human;
      committed = !persistentBuyer || !this.onFirearmUpgrade || this.onFirearmUpgrade(buyer, quote.weapon);
    } catch {
      committed = false;
    } finally {
      if (!committed) {
        quote.weapon.tier = tier;
        Object.assign(quote.weapon.gun, before);
        this.refundValor(quote.cost, owner);
      }
      this.firearmUpgradeInFlight = false;
    }
    if (committed) this.emit({ t: 'purchase', what: `${quote.weapon.def.name} · Tier ${tier + 1}`, cost: quote.cost });
    else this.emit({ t: 'denied', reason: 'Could not save the firearm upgrade. Valor was returned.' });
  }
  private purchaseFieldPerk(site: Interactable, floor: number, entity: Entity, owner: RewardOwner) {
    const perk = fieldPerkForRef(site.ref), perks = this.hordeFieldPerks;
    const t = this.world.get(entity, 'tf'), companion = this.companions.find(c => c.e === entity);
    const activeOwner = entity === this.player.e ? this.ownerForPlayer(this.player)
      : companion && this.rewardOwner(companion.hero, companion.slot, companion.human ? companion.rewardProfile ?? null : null);
    if (!perk || !perks || !t || !activeOwner || activeOwner.hero !== owner.hero || this.valorPool(activeOwner) !== this.valorPool(owner)
      || this.phase === 'over' || floor !== this.floor || this.entityFloor(entity) !== floor || this.onStairs(entity) || !this.party().includes(entity)
      || !this.interactables.some(it => it.id === site.id && it.kind === 'tower' && it.ref === site.ref)
      || !this.zoneOpen(this.zoneIndex(site.zone)) || Math.hypot(t.x - site.x, t.z - site.z) > site.radius) return false;
    if (!perks.buy(this.valorPool(owner), perk, cost => this.spend(cost, owner))) return false;
    this.emit({ t: 'purchase', what: `${HEROES[owner.hero].name} · ${perk.name}`, cost: perk.cost });
    return true;
  }
  override towerPrompt(it: Interactable, buyer = this.player) {
    const owner = this.ownerForPlayer(buyer), balance = this.valorFor(owner);
    if (it.ref === 'signature-lesson') return this.signatureLessonPrompt(it, owner);
    const state = this.floorState, blocked = (text: string, cost = 0) => ({ id: it.id, text: `${text}${cost ? ` · ${valorPriceText(cost, balance)}` : ''}`, cost, hold: false, run: () => this.emit({ t: 'denied', reason: text }) });
    const fieldPerk = fieldPerkForRef(it.ref);
    if (this.hordeFieldPerks && fieldPerk) {
      const title = `${fieldPerk.name} · ${fieldPerk.effect} for this run`;
      if (this.hordeFieldPerks.bonus(this.valorPool(owner), fieldPerk.id)) return blocked(`${title} · Already learned`);
      if (!this.zoneOpen(this.zoneIndex(it.zone))) return blocked(`${title} · Unlock this room first`, fieldPerk.cost);
      const floor = this.floor, cost = fieldPerk.cost;
      return { id: it.id, text: `Learn ${title} · ${valorPriceText(cost, balance)}`, cost, hold: true,
        run: () => { this.purchaseFieldPerk(it, floor, buyer.e, owner); } };
    }
    if (it.ref === INACTIVE_FIREARM_BENCH || this.hordeFieldPerks && it.ref === FIREARM_STATION_REF) return blocked(`${FIREARM_STATION_NAME} · ${INACTIVE_FIREARM_REASON}`);
    if (it.ref === FIREARM_STATION_REF) {
      const quote = firearmUpgradeQuote(buyer), floor = this.floor;
      const label = `${FIREARM_STATION_NAME} · ${quote.description}`;
      if (!quote.weapon) return blocked(`${label} · ${quote.reason}`, quote.cost);
      const { weapon, tier, cost } = quote;
      return { id: `${it.id}:${floor}:${weapon.inventoryUid}`, text: `${label} · ${valorPriceText(cost, balance)}`, cost, hold: true,
        run: () => this.purchaseFirearmUpgrade(buyer, floor, weapon, tier) };
    }
    if (it.ref === 'ammo') {
      const cost = HORDE_AMMO_STATION_COST, denial = hordeAmmoDenial(this, buyer);
      const detail = `${HORDE_AMMO_STATION_NAME} · refill all carried ${this.hordeFieldPerks ? 'bows' : 'firearms and bows'}`;
      if (denial) return blocked(`${detail} · ${this.hordeFieldPerks ? denial.replace('a firearm or bow', 'a bow') : denial}`, cost);
      return { id: it.id, text: `${detail} · ${valorPriceText(cost, balance)}`, cost, hold: true, run: () => {
        const reason = hordeAmmoDenial(this, buyer);
        if (reason) { this.emit({ t: 'denied', reason }); return; }
        if (this.entityFloor(buyer.e) !== this.floor || !this.spend(cost, owner)) return;
        refillHordeAmmo(this, buyer);
        this.emit({ t: 'message', text: `${HEROES[buyer.hero].name}: ammunition refilled`, kind: 'info' });
      } };
    }
    if (it.ref === 'up' || it.ref === 'down') {
      const to = this.floor + (it.ref === 'up' ? 1 : -1), denied = this.stairDenial(to, false, buyer.e), p = towerPressure(to);
      const cost = this.stairBalance(to);
      const payment = this.party().length > 1 && balance > 0 ? Math.min(balance, cost) : cost;
      const stock = floorSpecialty(to), route = this.routeProgress(to);
      const objective = route.done ? `${route.name} complete` : `${route.instruction} → ${route.reward}`;
      const forecast = `${this.nextWaveForecast()} · ${objective} · Stock: ${stock.stock}`;
      if (denied) return { ...blocked(denied, cost), text: `${floorLabel(to)} · ${denied} · ${forecast} · ${valorPriceText(cost, balance)}` };
      const price = payment < cost ? `Contribute ${payment} Valor toward ${cost} Valor remaining` : valorPriceText(cost, balance);
      return { id: it.id, text: `${it.ref === 'up' ? 'Ascend' : 'Descend'} to ${floorLabel(to)} · ${p.label}: damage dealt/taken ×${p.damage}, rewards ×${p.reward} · ${forecast} · ${price}${cost === 0 ? ' · unlocked' : ''}`, cost: payment, hold: true, run: () => {
        const needed = stairCost(to) - (this.gateContributions.get(to) ?? 0);
        if (!this.unlocked.has(to) && payment > 0 && payment < needed) {
          if (this.spend(payment, owner)) this.gateContributions.set(to, stairCost(to) - needed + payment);
        } else this.beginStair(to, false, buyer.e);
      } };
    }
    const specialty = floorSpecialty(this.floor);
    if (it.ref === 'vendor') return blocked(`Library quartermaster · ${specialty.advantage} · ${specialty.stock} in ${specialty.room} · Inventory / Purse to trade`);
    if (state.claimed.has(it.id)) return null;
    const offer = floorOffer(this.floor, it.ref === 'stock' ? `offer:${this.floor}:gallery` : it.ref ?? '');
    if (offer) {
      const effect = offer.kind === 'lesson' ? ` · actual gain ${MOD_LABEL[this.lessonEffect(offer).id](this.lessonEffect(offer).v)}` : '';
      const comparison = offer.kind === 'equipment' ? this.describeFloorOfferComparison(offer) : undefined;
      const text = `${offer.name} · ${offer.description}${effect}${comparison ? ` · ${comparison}` : ''}`;
      if (!state.clears) return blocked(`${text} · Clear one wave on this floor first`, offer.cost);
      if (!this.zoneOpen(this.zoneIndex(offer.zone))) return blocked(`${text} · Unlock its room first`, offer.cost);
      if (this.phase !== 'intermission') return blocked(`${text} · Buy between waves`, offer.cost);
      const denial = offer.kind === 'equipment' ? buyer === this.player ? this.itemCapacityDenial({ floor: this.floor, id: it.id, cost: offer.cost, hero: buyer.hero, offer }) : null : this.lessonEffect(offer).v <= 0 ? 'Lesson cap reached' : null;
      if (denial) return blocked(`${text} · ${denial}`, offer.cost);
      return { id: it.id, text: `Buy ${text} · ${valorPriceText(offer.cost, balance)}`, cost: offer.cost, hold: true, run: () => { this.purchaseFloorOffer(offer.id, buyer); } };
    }
    if (!state.clears) return blocked('Clear one wave on this floor to awaken its treasure and witness runes.');
    if (it.ref === 'room-secret') return { id: it.id, text: `${floorDesign(this.floor).secret} · ${this.zones.find(z => z.id === it.zone)?.name} · +${40 + this.pressure.distance * 10} base XP once · 0 Valor`, cost: 0, hold: true, run: () => {
      if (state.claimed.has(it.id) || !state.clears || !this.zoneOpen(this.zoneIndex(it.zone))) return;
      state.claimed.add(it.id); it.active = false; this.award(`${floorDesign(this.floor).title} room secret`, 40 + this.pressure.distance * 10);
    } };
    if (it.ref === 'sealed' && state.runes.size < 3) return blocked(`Witness Vault · find the three floor runes (${state.runes.size}/3)`);
    return { id: it.id, text: it.ref === 'rune' ? `Read witness rune · ${state.runes.size}/3 recovered` : it.ref === 'sealed' ? 'Open the sealed Witness Vault · guaranteed Rare gear' : 'Open treasure cache · permanent gear, XP and Valor', cost: 0, hold: true, run: () => {
      if (state.claimed.has(it.id) || !state.clears || it.ref === 'sealed' && state.runes.size < 3) return;
      const claim = () => { state.claimed.add(it.id); it.active = false; };
      if (it.ref === 'rune') { claim(); state.runes.add(it.id); this.award('Witness rune recovered', 75, 80); }
      else this.transactItem({ floor: this.floor, id: it.id, cost: 0, hero: buyer.hero, owner }, () => rollItem(this.lootRng, itemLevel(Math.max(1, this.round), this.opts.difficulty) + 2 * this.pressure.distance, { rank: this.opts.rank, hero: buyer.hero, min: it.ref === 'sealed' ? 'rare' : 'uncommon' }), () => {
        claim(); this.award(it.ref === 'sealed' ? 'Witness Vault opened' : 'Treasure recovered', it.ref === 'sealed' ? 400 : 100, it.ref === 'sealed' ? 500 : 150);
      });
    } };
  }
}
