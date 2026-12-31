import { HERO_IDS, type HeroId } from '../data/heroes';
import { isFirearm } from '../data/weapons';
import { CAMPAIGN_ROUTE } from '../campaign-story';
import { MISSION_TWO_ROUTE } from '../mission-two-story';
import { MISSION_THREE_ROUTE } from '../mission-three-story';
import type { CampaignSim } from '../campaign-sim';
import type { Sim } from '../sim';
import type { HordeTowerSim } from '../horde-tower';
import { createHordeFloorPurchaseHooks } from '../horde-floor-inventory';
import type { RewardOwner, InventoryPickupResult, Player, HordeCombatCounters } from '../types';
import { Rng } from '../../engine/math';
import { salvageYield, slotOf, type Item, type EquipSlot } from './loot';
import type { HordeLootAction } from '../horde-loot-choice';
import type { HordeExtractionRound } from '../horde-extraction';
import { HordeRunReceipt, type HordeBankedGold, type HordeReceiptCurrencies, type HordeReceiptOwner } from '../horde-run-receipt';
import { RewardRecipients } from './reward-recipients';
import { bankRun, type Banked } from './rewards';
import { recordCareerHordeKill } from './leaderboard';
import type { CampaignBanked } from './campaign-rewards';
import { hordeFirearmRule, saveProfile, type Profile } from './save';
import {
  beginCampaignSession, beginCampaignGuestSession, endCampaignSession, applyCampaignSceneGear, checkpointCampaignInventory,
  grantCampaignReward, receiveCampaignItem, inventoryItems, itemValidAtStoryPoint, modeInventoriesForRendering,
  beginHordeRun, endHordeRun, recoverHordeCarry, acceptHordePickup, pickupGuard,
  withdrawArchiveItem, depositHordeItem, hordeRunReceipt, allOwnedItems,
  type InventoryContext, type HordeSession, type StoryPoint, type TransferResult,
} from './mode-inventory';
import { companionSpecs, simOptionsFor } from './loadout';
import { sanitizeHealingXp } from '../healing';
import { restoreCarriedWeapons, syncCarriedWeapons, sanitizeCarriedWeapon, snapshotWeapon, type WeaponPickupRequest } from './carried-weapons';
import { equipCharacterWeapon } from './character-inventory';
import { carryCapacity } from './carry-capacity';

interface HordeParticipation { rounds: number; bonusXp: number; contracts: number }
interface Participant {
  profile: Profile; hero: HeroId; session?: HordeSession; human: boolean; kills: number;
  enemySilver: number; savedValorEarned: number; combat: HordeCombatCounters;
  joined?: HordeParticipation;
  credited: HordeParticipation;
  campaignGuestActive?: boolean;
}
type VisualProfile = Pick<Profile, 'stash' | 'equipped'>;
interface EquipmentView {
  key: string;
  sources: (Item[] | undefined)[];
  profile: VisualProfile;
}
interface HordeSettlementDraft { currencies: Partial<HordeReceiptCurrencies>; items: Item[]; goldBreakdown?: HordeBankedGold }
export interface GameplayInventoryOptions {
  profile?: Profile; hero: HeroId; training?: boolean; runId?: string;
  campaign?: { mission: number; start?: 'beginning' | 'continue' };
  save?: (profile: Profile) => void;
}

/** The client and headless flow tests share this actual gameplay wiring. */
export class GameplayInventory {
  readonly profile?: Profile;
  readonly recipients: RewardRecipients;
  readonly participants = new Map<string, Participant>();
  readonly runId: string;
  readonly training: boolean;
  readonly noHordeFirearms: boolean;
  readonly hordeReceipt?: HordeRunReceipt;
  primaryBanked: Banked | CampaignBanked | null = null;
  private sim?: Sim;
  private finished = false;
  private readonly persist: (profile: Profile) => void;
  private readonly dirty = new Map<Profile, (() => void)[]>();
  private inTick = false;
  private lastSaveError?: unknown;
  private publishSettlement?: () => void;
  private campaign?: GameplayInventoryOptions['campaign'];
  private initialHero: HeroId;
  private weaponPlayers = new Map<Player, Participant>();
  private weaponTransactions = new Set<Participant>();
  private settledGroundLoot = new Set<string>();
  private equipmentViews = new WeakMap<Profile, EquipmentView>();
  constructor(options: GameplayInventoryOptions) {
    this.training = !!options.training; this.initialHero = options.hero;
    this.profile = this.training && options.profile ? structuredClone(options.profile) : options.profile;
    this.persist = this.training ? () => {} : options.save ?? saveProfile;
    this.campaign = options.campaign;
    if (!this.training && !this.campaign) this.hordeReceipt = new HordeRunReceipt();
    if (this.profile) {
      // Loading straight into Campaign must recover a crashed Horde match too.
      // Deliberately prepared Archive carry (started:false) remains untouched.
      recoverHordeCarry(this.profile, true);
      if (this.campaign) beginCampaignSession(this.profile, this.campaign.mission, this.campaign.start ?? 'continue');
      else endCampaignSession(this.profile);
    }
    this.runId = options.runId ?? (!this.campaign ? this.profile?.inventory.horde[options.hero]?.runId : undefined) ?? `match-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    this.recipients = new RewardRecipients({ profile: this.profile, training: this.training, save: profile => this.saveReward(profile),
      onSilverCredited: (profile, hero, silver) => this.noteHordeIncome(profile, hero, { silver }),
      campaign: this.campaign ? { missionId: this.campaign.mission, killIndex: () => this.sim?.stats.kills ?? 0, point: () => this.storyPoint() } : undefined });
    if (this.profile) {
      this.track(this.profile, options.hero, false);
      // Withdraw each AI's selected gear before building its Sim options.
      // Prepared carry is not in the Archive stash, but must still grant bonuses.
      if (!this.campaign && !this.training) for (const companion of companionSpecs(this.profile, options.hero)) this.track(this.profile, companion.hero, false);
    }
    this.noHordeFirearms = !this.training && !this.campaign && !!this.profile && hordeFirearmRule(this.profile) === 'disabled';
  }
  private key(profile: Profile, hero: HeroId) { return `${profile.profileId}:${hero}`; }
  private receiptOwner({ profile, hero, human }: Participant): HordeReceiptOwner {
    const role = profile === this.profile && hero === this.initialHero ? 'P1' : human ? 'P2' : 'Companion';
    return { profileId: profile.profileId, hero, role };
  }
  /** All income is applied to the live profile exactly once. A failed storage
   * write keeps the latest profile dirty. Retrying never reruns combat. */
  get hasPendingRewards() { return this.dirty.size > 0; }
  private markDirty(profile: Profile) {
    if (!this.training && !this.dirty.has(profile)) this.dirty.set(profile, []);
  }
  saveReward(profile: Profile) {
    if (this.training || this.finished) return;
    this.markDirty(profile);
    if (!this.inTick) this.flushRewards();
  }
  combatTick(step: () => void) {
    if (this.inTick) { step(); return; }
    this.inTick = true;
    try { step(); }
    finally {
      this.inTick = false;
      // Settlement already made its own synchronous attempt. Leave a failed
      // result pending for the recovery UI rather than retrying every frame.
      if (!this.finished && this.hasPendingRewards && !this.lastSaveError) this.flushRewards();
    }
  }
  private acknowledge(profile: Profile) {
    const actions = this.dirty.get(profile);
    this.dirty.delete(profile);
    if (!this.hasPendingRewards) this.lastSaveError = undefined;
    if (actions) for (const action of actions) action();
  }
  /** Purchases and other reversible transactions retain synchronous errors so
   * the caller can refund them. A successful write includes any prior income. */
  private save(profile: Profile) {
    this.persist(profile);
    this.acknowledge(profile);
  }
  flushRewards(): boolean {
    for (const profile of this.dirty.keys()) {
      try { this.persist(profile); }
      catch (error) { this.lastSaveError = error; continue; }
      this.acknowledge(profile);
    }
    if (this.hasPendingRewards) return false;
    const publish = this.publishSettlement;
    this.publishSettlement = undefined;
    publish?.();
    return true;
  }
  /** Capture the original wave even if storage only succeeds on a later retry. */
  noteHordeIncome(profile: Profile, hero: HeroId, amounts: Partial<HordeReceiptCurrencies>) {
    if (!this.hordeReceipt || !this.sim || this.finished) return;
    const participant = this.participants.get(this.key(profile, hero));
    if (participant?.profile !== profile) return;
    const round = this.sim.round, owner = this.receiptOwner(participant), receipt = this.hordeReceipt;
    const pending = this.dirty.get(profile);
    if (pending) pending.push(() => receipt.earn(round, owner, amounts));
    else receipt.earn(round, owner, amounts);
  }
  private activeCarry(participant: Participant) {
    const { profile, hero, session } = participant, carry = profile.inventory.horde[hero];
    return !this.finished && session && carry?.started && carry.runId === session.runId
      && carry.items === session.items && !hordeRunReceipt(profile, hero, session.runId) ? carry : undefined;
  }
  private track(profile: Profile, hero: HeroId, human: boolean): Participant {
    const key = this.key(profile, hero), found = this.participants.get(key);
    if (found) { found.human ||= human; return found; }
    let session: HordeSession | undefined;
    if (!this.campaign) {
      if (!this.training && !profile.hordeFirearms) profile.hordeFirearms = hordeFirearmRule(profile) ?? 'enabled';
      endCampaignSession(profile);
      session = beginHordeRun(profile, hero, { runId: this.runId, training: this.training, started: true });
    }
    const participant: Participant = { profile, hero, session, human, kills: 0, enemySilver: 0, savedValorEarned: 0,
      combat: { meleeKills: 0, gunKills: 0, magicKills: 0, finishers: 0, perfectParries: 0, revealedKills: 0, backstabs: 0, blueChains: 0 },
      credited: { rounds: 0, bonusXp: 0, contracts: 0 } };
    this.participants.set(key, participant); this.saveReward(profile); return participant;
  }
  registerPlayer(profile: Profile, hero: HeroId): Profile {
    if (!this.campaign && !this.training && !this.noHordeFirearms && hordeFirearmRule(profile) === 'disabled') {
      throw new Error('A No Firearms save can join only a No Firearms Horde run.');
    }
    const retained = this.recipients.register(this.training ? structuredClone(profile) : profile);
    const participant = this.track(retained, hero, true);
    if (this.campaign) {
      if (retained !== this.profile && !participant.campaignGuestActive) {
        beginCampaignGuestSession(retained, this.campaign.mission, this.storyPoint());
        participant.campaignGuestActive = true;
      }
      this.syncCampaign(retained, hero);
    } else if (retained !== this.profile) {
      participant.joined ??= this.hordeParticipation();
    }
    return retained;
  }
  private hordeParticipation(): HordeParticipation {
    return { rounds: this.sim?.stats.roundsSurvived ?? 0,
      bonusXp: (this.sim as (Sim & { bonusXp?: number }) | undefined)?.bonusXp ?? 0,
      contracts: this.sim?.stats.contractsCompleted ?? 0 };
  }
  private closeHordeParticipation(participant: Participant) {
    if (!participant.joined) return;
    const current = this.hordeParticipation();
    participant.credited.rounds += Math.max(0, current.rounds - participant.joined.rounds);
    participant.credited.bonusXp += Math.max(0, current.bonusXp - participant.joined.bonusXp);
    participant.credited.contracts += Math.max(0, current.contracts - participant.joined.contracts);
    participant.joined = undefined;
  }
  disconnectPlayer(profile: Profile, hero: HeroId) {
    if (profile === this.profile) return;
    const participant = this.participants.get(this.key(profile, hero));
    if (!participant) return;
    if (this.campaign) {
      if (!participant.campaignGuestActive) return;
      endCampaignSession(profile);
      participant.campaignGuestActive = false;
      this.saveReward(profile);
    } else {
      this.syncWeapons(profile);
      this.closeHordeParticipation(participant);
      this.saveReward(profile);
    }
  }
  storyPoint(): StoryPoint {
    const sim = this.sim as CampaignSim | undefined;
    const checkpoint = this.profile?.campaign?.checkpoints?.[this.campaign?.mission ?? 1];
    return { mission: this.campaign?.mission ?? 1, scene: sim?.storySceneIndex ?? checkpoint?.scene ?? 0, beat: sim?.storyBeatIndex ?? checkpoint?.beat ?? 0 };
  }
  context(profile = this.profile, hero = this.sim?.player.hero ?? this.initialHero): InventoryContext {
    return this.campaign ? { mode: 'campaign', point: this.storyPoint(), training: this.training } : { mode: this.training ? 'archive' : 'horde', noHordeFirearms: this.noHordeFirearms, runId: profile ? this.participants.get(this.key(profile, hero))?.session?.runId ?? this.runId : this.runId, training: this.training };
  }
  options(profile = this.profile, hero = this.initialHero) { return profile ? { ...simOptionsFor(profile, hero, this.context(profile, hero)), noHordeFirearms: this.noHordeFirearms } : undefined; }
  bind(sim: Sim, campaignRewards?: CampaignSim['rewards']) {
    this.sim = sim; sim.primaryProfileId = this.profile?.profileId;
    sim.hordeReceipt = this.hordeReceipt;
    if (!this.profile && !this.training) return;
    sim.onHealingCast = player => {
      const owner = sim.ownerForPlayer(player);
      const profile = owner.companion < 0 ? this.profile : owner.profileId ? this.recipients.profilesById.get(owner.profileId) : undefined;
      const progress = profile?.heroes[owner.hero];
      if (this.finished || !profile || !progress) return;
      const previous = sanitizeHealingXp(progress.healingXp), next = sanitizeHealingXp(previous + 1);
      if (next === previous) return previous;
      progress.healingXp = next;
      try { this.save(profile); }
      catch (error) { progress.healingXp = previous; throw error; }
      return next;
    };
    if (campaignRewards && this.profile) this.recipients.retainCampaignRewards(this.profile, campaignRewards);
    if (!this.campaign && this.profile && !this.training) {
      const primary = this.participants.get(this.key(this.profile, this.initialHero))!;
      sim.pack = primary.session!.items;
      sim.onInventoryCapacity = () => carryCapacity(primary.profile);
      for (const c of sim.companions) if (!c.human && !c.rewardProfile) this.track(this.profile, c.hero, false);
      this.bindWeaponPlayer(this.profile, sim.player);
    }
    sim.onSilverDrop = (hero, amount, slot, profileId) => {
      const profile = profileId ? this.recipients.profilesById.get(profileId) : this.profile;
      this.syncWeapons(profile);
      if (profile) {
        const participant = this.track(profile, hero, slot >= 0 && !!profileId);
        if (this.campaign && profile !== this.profile && !participant.campaignGuestActive) return;
        if (profile === this.profile || participant.joined || participant.campaignGuestActive) {
          participant.kills++; participant.enemySilver += amount;
        }
      }
      this.recipients.onSilverDrop(hero, amount, slot, profileId);
    };
    if (!this.campaign && !this.training) {
      const host = this.profile && this.participants.get(this.key(this.profile, this.initialHero));
      sim.onHordeValor = (amount, owner) => {
        if (this.finished) return;
        const participant = owner ? this.humanHordeParticipant(owner) ?? (!sim.personalValor ? host : undefined) : host;
        if (participant) participant.savedValorEarned += amount;
      };
      sim.onHordeKill = (owner, id, credit) => {
        if (this.finished || credit === 'other') return;
        const profile = owner.profileId ? this.recipients.profilesById.get(owner.profileId) : this.profile;
        if (profile) recordCareerHordeKill(profile.leaderboards, owner.hero, id);
        // The following Silver credit saves the same owner/profile once.
      };
      sim.onHordeCombat = (owner, counters) => {
        const participant = this.humanHordeParticipant(owner);
        if (!participant) return;
        for (const stat of Object.keys(counters) as (keyof HordeCombatCounters)[]) participant.combat[stat] += counters[stat] ?? 0;
      };
      sim.resolveFullLoot = (item, owner, action) => this.resolveFullLoot(item, owner, action);
    }
    sim.onInventoryPickup = (item, owner, source) => this.receive(item, owner, source !== 'purchase');
    sim.onWeaponPickup = this.receiveWeapon;
    sim.canReceiveWeapon = player => {
      if (this.campaign || this.training) return true;
      const participant = this.weaponPlayers.get(player);
      return !!participant?.session && pickupGuard(participant.profile, participant.hero, undefined, participant.session);
    };
    sim.onWeaponStateChanged = player => {
      if (this.finished) return;
      if (player) {
        const owner = this.weaponPlayers.get(player);
        if (owner) { this.syncWeapons(owner.profile); this.saveReward(owner.profile); }
        return;
      }
      this.syncWeapons();
      for (const p of new Set([...this.weaponPlayers.values()].map(x => x.profile))) this.saveReward(p);
    };
    if (sim.personalValor) (sim as HordeTowerSim).onFirearmUpgrade = (player, spoil) => {
      const participant = this.weaponPlayers.get(player), owner = sim.ownerForPlayer(player);
      if (!participant || participant.hero !== owner.hero || participant.profile.profileId !== owner.profileId) return false;
      const saved = snapshotWeapon(spoil, sim.time, player.gunSlot);
      const item = saved && this.activeCarry(participant)?.items.find(it => it.uid === saved.uid && it.owner === participant.hero && !it.campaign);
      if (!saved || !item?.weapon || item.weapon.id !== saved.weapon.id) return false;
      const previous = item.weapon;
      item.weapon = saved.weapon;
      try { this.save(participant.profile); return true; }
      catch { item.weapon = previous; return false; }
    };
    sim.onRunEnd = reason => { this.finishSafely(reason === 'extracted'); };
    // Horde floor bonus drops still call the compatible legacy recipient hook.
    sim.onLootDrop = (item, slot, profileId) => { sim.receiveInventoryLoot(item, { hero: item.owner ?? item.hero ?? sim.player.hero, companion: slot, profileId }); return true; };
    if (this.campaign && this.profile) this.syncCampaign();
  }
  /** Retain the actual player object after P2 disconnect/slot reuse too. */
  bindWeaponPlayer(profile: Profile, player: Player) {
    if (this.campaign || this.training) return;
    const participant = this.participants.get(this.key(profile, player.hero));
    if (!participant?.session) return;
    for (const [previous, owner] of this.weaponPlayers) if (owner === participant && previous !== player) {
      syncCarriedWeapons(participant.session.items, previous, this.sim?.time ?? 0);
      this.weaponPlayers.delete(previous);
    }
    this.weaponPlayers.set(player, participant);
    restoreCarriedWeapons(player, participant.session.items, { time: this.sim?.time ?? 0, noHordeFirearms: this.noHordeFirearms });
  }
  syncWeapons(profile?: Profile) {
    if (this.campaign || this.training) return;
    for (const [player, participant] of this.weaponPlayers) if (!profile || participant.profile === profile) {
      const carry = this.activeCarry(participant);
      if (carry) syncCarriedWeapons(carry.items, player, this.sim?.time ?? 0);
    }
  }
  /** Menu mutation already happened: remove sold/deposited selections before
   * restoring so a stale runtime spoil cannot summon the item back. */
  refreshWeaponSelection(profile: Profile, selectHero?: HeroId) {
    if (this.campaign || this.training) return;
    for (const [player, participant] of this.weaponPlayers) if (participant.profile === profile) {
      const { mode, lastRanged, gunSlot, meleeSlot } = player;
      const gunUid = player.spoils[gunSlot]?.inventoryUid, meleeUid = player.spoils[meleeSlot]?.inventoryUid;
      restoreCarriedWeapons(player, this.activeCarry(participant)?.items ?? [], { time: this.sim?.time ?? 0, noHordeFirearms: this.noHordeFirearms });
      // Gear transfers preserve a surviving active weapon (including the other
      // hero on a shared profile). An explicit Hold action selects its new kit.
      if (participant.hero === selectHero) continue;
      const gunSurvives = !!gunUid && player.spoils[gunSlot]?.inventoryUid === gunUid && !!player.spoils[gunSlot]?.gun;
      const meleeSurvives = !!meleeUid && player.spoils[meleeSlot]?.inventoryUid === meleeUid && !player.spoils[meleeSlot]?.gun;
      if (gunSurvives) player.gunSlot = gunSlot;
      if (meleeSurvives) player.meleeSlot = meleeSlot;
      if (lastRanged === 'magic' || gunSurvives) player.lastRanged = lastRanged;
      if (mode === 'magic' || mode === 'gun' && gunSurvives || mode === 'melee' && (meleeSlot < 0 || meleeSurvives)) player.mode = mode;
    }
  }
  /** A write can fail after changing the held slots of more than one weapon.
   * Preserve live selections for every hero sharing the profile. */
  private snapshotWeaponSelection(profile: Profile) {
    const equipmentBefore = HERO_IDS.map(h => ({ equipment: profile.equipped[h], slots: { ...profile.equipped[h] } }));
    const weaponsBefore = allOwnedItems(profile).filter(it => it.weapon).map(item => ({ item, owner: item.owner, weapon: { ...item.weapon! } }));
    const playersBefore = [...this.weaponPlayers].filter(([, p]) => p.profile === profile).map(([player]) => ({ player, state: { spoils: player.spoils, mode: player.mode, lastRanged: player.lastRanged, gunSlot: player.gunSlot, meleeSlot: player.meleeSlot } }));
    return () => {
      for (const { equipment, slots } of equipmentBefore) { for (const slot of Object.keys(equipment) as (keyof typeof equipment)[]) delete equipment[slot]; Object.assign(equipment, slots); }
      for (const { item, weapon, owner } of weaponsBefore) {
        item.weapon = weapon;
        if (owner === undefined) delete item.owner; else item.owner = owner;
      }
      for (const saved of playersBefore) Object.assign(saved.player, saved.state);
    };
  }
  /** Validate before snapshotting: a rejected transfer must not mutate gear or
   * attach a stale menu to a replacement run/profile. */
  transferBankItem(profile: Profile, hero: HeroId, uid: string, direction: 'withdraw' | 'deposit', runId: string | undefined): TransferResult {
    if (this.training) return { ok: false, reason: 'training' };
    if (this.campaign) return { ok: false, reason: 'campaign-item' };
    const participant = this.participants.get(this.key(profile, hero));
    const carry = participant && participant.profile === profile && this.activeCarry(participant);
    if (!this.sim || this.sim.outcome || !carry || !runId || carry.runId !== runId || this.weaponTransactions.has(participant!)) return { ok: false, reason: 'no-run' };
    const item = (direction === 'withdraw' ? profile.stash : carry.items).find(it => it.uid === uid);
    if (!item) return { ok: false, reason: 'not-found' };
    if (item.campaign) return { ok: false, reason: 'campaign-item' };
    if (direction === 'withdraw' && this.noHordeFirearms && item.weapon && isFirearm(item.weapon.id)) return { ok: false, reason: 'firearms-disabled' };
    if (item.owner && item.owner !== hero || direction === 'withdraw' && item.hero && item.hero !== hero) return { ok: false, reason: 'wrong-owner' };
    if (direction === 'withdraw' && carry.items.length >= carryCapacity(profile)) return { ok: false, reason: 'full' };
    const bankBefore = [...profile.stash], carryBefore = [...carry.items], ownerBefore = item.owner;
    const restoreWeapons = this.snapshotWeaponSelection(profile);
    this.weaponTransactions.add(participant!);
    try {
      this.syncWeapons(profile);
      const result = direction === 'withdraw' ? withdrawArchiveItem(profile, hero, uid, runId) : depositHordeItem(profile, hero, uid, runId);
      if (result.ok) {
        this.refreshWeaponSelection(profile); this.save(profile);
        this.hordeReceipt?.archiveWeaponTransfer(this.receiptOwner(participant!), item, direction);
      }
      return result;
    } catch (error) {
      profile.stash.splice(0, profile.stash.length, ...bankBefore); carry.items.splice(0, carry.items.length, ...carryBefore);
      if (ownerBefore === undefined) delete item.owner; else item.owner = ownerBefore;
      restoreWeapons();
      throw error;
    } finally { this.weaponTransactions.delete(participant!); }
  }
  private changeWeapon(profile: Profile, hero: HeroId, uid: string, slot?: 0 | 1) {
    if (this.campaign || this.training || this.finished) return false;
    const participant = this.participants.get(this.key(profile, hero));
    if (!participant || participant.profile !== profile || this.weaponTransactions.has(participant)) return false;
    const item = this.activeCarry(participant)?.items.find(it => it.uid === uid);
    if (!item?.weapon) return false;
    const restore = this.snapshotWeaponSelection(profile);
    this.weaponTransactions.add(participant);
    try {
      this.syncWeapons(profile);
      if (slot === undefined) {
        delete item.weapon.heldSlot;
        if (profile.equipped[hero].attunement === uid) delete profile.equipped[hero].attunement;
      } else if (!equipCharacterWeapon(profile, hero, uid, slot, this.context(profile, hero))) {
        restore(); return false;
      }
      this.refreshWeaponSelection(profile, slot === undefined ? undefined : hero);
      this.save(profile);
      return true;
    } catch (error) {
      restore();
      throw error;
    } finally { this.weaponTransactions.delete(participant); }
  }
  equipWeapon(profile: Profile, hero: HeroId, uid: string, slot: 0 | 1) {
    return this.changeWeapon(profile, hero, uid, slot);
  }
  unequipWeapon(profile: Profile, hero: HeroId, uid: string) {
    return this.changeWeapon(profile, hero, uid);
  }
  receiveWeapon = (request: WeaponPickupRequest): InventoryPickupResult => {
    // Authored Campaign and training weapons are temporary runtime props.
    if (request.mode === 'campaign' || this.campaign || this.training) return 'accepted';
    if (this.finished) return 'ignored';
    const participant = this.weaponPlayers.get(request.player), weapon = sanitizeCarriedWeapon(request.item.weapon);
    if (!participant?.session || !weapon || this.noHordeFirearms && isFirearm(weapon.id) || request.item.campaign || request.item.owner !== participant.hero) return 'ignored';
    const { profile, hero, session } = participant;
    if (this.weaponTransactions.has(participant)) return 'ignored';
    if (!pickupGuard(profile, hero, request.item, session)) return 'full';
    this.weaponTransactions.add(participant);
    try {
      const before = session.items.map(item => ({ item, weapon: item.weapon && structuredClone(item.weapon) }));
      const existed = session.items.find(item => item.uid === request.item.uid);
      // The request snapshots are captured before giveWeapon changes either slot.
      for (const saved of request.equipped) {
        const old = session.items.find(it => it.uid === saved.uid);
        if (old?.weapon) old.weapon = sanitizeCarriedWeapon(saved.weapon);
      }
      if (!existed && !acceptHordePickup(profile, hero, request.item, session)) {
        for (const saved of before) saved.item.weapon = saved.weapon;
        return 'ignored';
      }
      const item = existed ?? request.item;
      for (const old of session.items) if (old.weapon?.heldSlot === request.slot) delete old.weapon.heldSlot;
      item.weapon = { ...weapon, heldSlot: request.slot };
      try { this.save(profile); }
      catch (error) {
        if (!existed) session.items.splice(session.items.indexOf(item), 1);
        for (const saved of before) saved.item.weapon = saved.weapon;
        throw error;
      }
      return 'accepted';
    } finally { this.weaponTransactions.delete(participant); }
  };
  private humanHordeParticipant(owner: RewardOwner) {
    if (this.finished || this.training || this.campaign || owner.companion >= 0 && !owner.profileId) return;
    const profile = owner.profileId ? this.recipients.profilesById.get(owner.profileId) : this.profile;
    const participant = profile && this.participants.get(this.key(profile, owner.hero));
    if (participant && (owner.companion < 0 ? profile === this.profile && owner.hero === this.initialHero : participant.joined)) return participant;
  }

  /** Roll salvage deterministically for this drop so inspecting it costs no combat RNG. */
  fullLootOptions(item: Item, owner: RewardOwner) {
    const participant = this.humanHordeParticipant(owner);
    const carry = participant && this.activeCarry(participant);
    if (!participant || !carry || carry.items.length < carryCapacity(participant.profile) || item.campaign || item.owner && item.owner !== owner.hero
      || item.hero && item.hero !== owner.hero || this.settledGroundLoot.has(item.uid)
      || allOwnedItems(participant.profile).some(owned => owned.uid === item.uid)) return;
    let seed = 2166136261;
    for (const ch of item.uid) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619);
    return { swap: carry.items.filter(it => !it.weapon), salvage: salvageYield(item, new Rng(seed >>> 0)) };
  }

  private resolveFullLoot(item: Item, owner: RewardOwner, action: HordeLootAction) {
    const participant = this.humanHordeParticipant(owner);
    const options = this.fullLootOptions(item, owner);
    const carry = participant && this.activeCarry(participant);
    if (!participant || !carry || !options) return false;
    const { profile, hero } = participant;
    const old = action === 'salvage' ? undefined : options.swap.find(it => it.uid === action.swapUid);
    if (action !== 'salvage' && !old) return false;
    const equipment = profile.equipped[hero];
    const slots = Object.keys(equipment) as EquipSlot[];
    const replaced = old ? slots.filter(slot => equipment[slot] === old.uid) : [];
    const oldOwner = item.owner;
    const index = old ? carry.items.indexOf(old) : -1;
    if (old) {
      item.owner = hero;
      carry.items[index] = item;
      profile.stash.push(old);
      for (const slot of replaced) {
        if (slotOf(slot) === item.slot) equipment[slot] = item.uid;
        else delete equipment[slot];
      }
    } else {
      profile.dust += options.salvage.dust; profile.glass += options.salvage.glass;
    }
    this.settledGroundLoot.add(item.uid);
    try { this.save(profile); }
    catch (error) {
      this.settledGroundLoot.delete(item.uid);
      if (old) {
        carry.items[index] = old; profile.stash.splice(profile.stash.indexOf(old), 1); item.owner = oldOwner;
        for (const slot of replaced) equipment[slot] = old.uid;
      } else { profile.dust -= options.salvage.dust; profile.glass -= options.salvage.glass; }
      throw error;
    }
    if (!old) this.noteHordeIncome(profile, hero, options.salvage);
    return true;
  }

  extractionMilestoneClaimed(round: HordeExtractionRound) {
    const current = this.hordeParticipation().rounds;
    return ![...this.participants.values()].some(participant => {
      const primary = participant.profile === this.profile && participant.hero === this.initialHero;
      const rounds = primary ? current : participant.joined && participant.credited.rounds + current - participant.joined.rounds;
      return typeof rounds === 'number' && rounds >= round && (participant.profile.stats.hordeExtractionClaims?.[participant.hero] ?? 0) < round;
    });
  }

  receive = (item: Item, owner: RewardOwner, reward = false): InventoryPickupResult => {
    if (this.training || this.finished) return 'ignored';
    const profile = owner.profileId ? this.recipients.profilesById.get(owner.profileId) : this.profile;
    if (!profile) return 'ignored';
    this.syncWeapons(profile);
    const participant = this.track(profile, owner.hero, owner.companion >= 0 && !!owner.profileId);
    if (this.campaign) {
      const point = this.storyPoint(), result = receiveCampaignItem(profile, owner.hero, item, point);
      if (result !== 'accepted') return result;
      checkpointCampaignInventory(profile, owner.hero, point); this.saveReward(profile); return 'accepted';
    }
    if (!pickupGuard(profile, owner.hero, item, participant.session)) return 'full';
    const oldOwner = item.owner;
    if (!acceptHordePickup(profile, owner.hero, item, participant.session)) return 'ignored';
    if (reward) { this.saveReward(profile); return 'accepted'; }
    try { this.save(profile); }
    catch (error) { const at = participant.session!.items.findIndex(it => it.uid === item.uid); if (at >= 0) participant.session!.items.splice(at, 1); item.owner = oldOwner; throw error; }
    return 'accepted';
  };
  /** The floor adapter owns its transaction; committed delivery is saved once. */
  get floorPurchaseHooks() {
    const primary = this.profile && this.participants.get(this.key(this.profile, this.initialHero));
    return primary?.session ? createHordeFloorPurchaseHooks(primary.profile, primary.session, profile => {
      this.syncWeapons(profile);
      // This hook runs after non-refundable delivery. Keep the item dirty if
      // storage fails, and let the existing purchase prompt show its warning.
      this.markDirty(profile);
      this.save(profile);
    }) : undefined;
  }
  syncCampaign(profile = this.profile, hero?: HeroId) {
    if (!this.campaign || !profile) return;
    const point = this.storyPoint(), sim = this.sim as CampaignSim | undefined;
    const route = point.mission === 1 ? CAMPAIGN_ROUTE : point.mission === 2 ? MISSION_TWO_ROUTE : MISSION_THREE_ROUTE;
    const scene = sim?.storyScene ?? route[point.scene];
    if (!scene) return;
    // Authored reward writes belong to the host's campaign. Guest equipment is transient.
    if (profile === this.profile) {
      const rewards = profile.stash.filter(it => !!it.campaign);
      profile.stash = profile.stash.filter(it => !it.campaign);
      for (const item of rewards) grantCampaignReward(profile, item.owner ?? scene.hero, { id: item.campaign!.reward, name: item.name, slot: item.slot, affixes: item.affixes, essential: item.campaign!.essential }, point);
    }
    const active = hero ?? scene.hero;
    applyCampaignSceneGear(profile, active === scene.hero ? scene : { ...scene, hero: active, inventoryKit: undefined }, point);
    if (sim && profile === this.profile) { Object.assign(sim.opts, simOptionsFor(profile, sim.player.hero, { mode: 'campaign', point })); sim.refreshHeroAttributes(); }
  }
  visualProfile(profile: Profile | undefined | null): VisualProfile | undefined {
    if (!profile) return undefined;
    const data = modeInventoriesForRendering(profile), point = this.campaign ? this.storyPoint() : undefined;
    const equipped = this.campaign
      ? Object.fromEntries(HERO_IDS.map(hero => [hero, data.campaign[hero].equipped])) as Profile['equipped']
      : profile.equipped;
    const sources = this.campaign ? [...HERO_IDS.map(hero => data.campaign[hero].items), data.campaignLegacy]
      : this.training ? [profile.stash] : HERO_IDS.map(hero => data.horde[hero]?.items);
    const key = JSON.stringify([point, data.session?.id, sources.map(items => items?.length),
      HERO_IDS.map(hero => [Object.entries(equipped[hero]), data.horde[hero]?.runId,
        data.session?.available[hero]?.length, point && data.campaign[hero].attempts[point.mission]?.sold.length])]);
    const cached = this.equipmentViews.get(profile);
    if (cached?.key === key && cached.sources.every((items, index) => items === sources[index])) return cached.profile;

    const visible = new Map<string, Item>();
    for (const hero of HERO_IDS) {
      const equippedIds = new Set(Object.values(equipped[hero]));
      if (!equippedIds.size) continue;
      if (this.campaign) {
        const story = data.campaign[hero];
        for (const uid of equippedIds) {
          const item = story.items.find(it => it.uid === uid) ?? data.campaignLegacy.find(it => it.uid === uid);
          if (item && itemValidAtStoryPoint(profile, hero, item, point)) visible.set(uid, item);
        }
      } else {
        for (const item of inventoryItems(profile, hero, this.context(profile, hero))) {
          if (equippedIds.has(item.uid)) visible.set(item.uid, item);
        }
      }
    }
    const visual = { stash: [...visible.values()], equipped };
    this.equipmentViews.set(profile, { key, sources, profile: visual });
    return visual;
  }
  /** Existing non-UI callers receive a storage error, while the game can keep
   * its recovery controls open and repeat just the unacknowledged saves. */
  finish(extracted: boolean, codex: string[] = []): Banked | CampaignBanked | null {
    if (!this.finishSafely(extracted, codex)) throw this.lastSaveError;
    return this.primaryBanked;
  }
  finishSafely(extracted: boolean, codex: string[] = []): boolean {
    if (this.finished) return this.flushRewards();
    if (this.training || !this.sim) return true;
    const sim = this.sim, s = sim.stats;
    let banked: Banked | CampaignBanked | null = null;
    const drafts = new Map<Participant, HordeSettlementDraft>();
    this.syncWeapons();
    if (this.campaign) {
      const campaign = sim as CampaignSim;
      if (this.profile) {
        this.syncCampaign();
        banked = campaign.rewards.finish(sim.player.hero, campaign.completed, sim.pack, sim.salvaged, extracted);
        endCampaignSession(this.profile);
        this.markDirty(this.profile);
      }
      for (const participant of this.participants.values()) if (participant.campaignGuestActive) {
        endCampaignSession(participant.profile);
        participant.campaignGuestActive = false;
        this.markDirty(participant.profile);
      }
    } else {
      const bonus = (sim as Sim & { bonusXp?: number }).bonusXp ?? 0;
      const draftFor = (participant: Participant) => {
        let draft = drafts.get(participant);
        if (!draft) { draft = { currencies: {}, items: [] }; drafts.set(participant, draft); }
        return draft;
      };
      const returnGear = (participant: Participant, runId: string) => {
        const { profile, hero } = participant;
        endHordeRun(profile, hero, runId);
        this.markDirty(profile);
        const returned = new Set(hordeRunReceipt(profile, hero, runId)?.items ?? []);
        draftFor(participant).items = profile.stash.filter(item => returned.has(item.uid));
      };
      for (const participant of this.participants.values()) {
        const primary = participant.profile === this.profile && participant.hero === this.initialHero;
        if (!participant.session) continue;
        if (!primary && !participant.human) { returnGear(participant, participant.session.runId); continue; }
        const connected = !!participant.joined;
        if (!primary) this.closeHordeParticipation(participant);
        const rounds = primary ? s.roundsSurvived : participant.credited.rounds;
        const kills = primary ? s.kills : participant.kills;
        if (!primary && !rounds && !kills && !participant.savedValorEarned && !Object.values(participant.combat).some(Boolean)) {
          returnGear(participant, participant.session.runId);
          continue;
        }
        const milestone = primary || connected ? sim.extractionMilestone : undefined;
        const extractionMilestone = milestone?.round === 10 && rounds >= 5 && rounds < 10
          ? { round: 5, rarity: 'uncommon', slot: milestone.slot } as const : milestone;
        const outcome = {
          hero: participant.hero, runId: participant.session.runId,
          companions: primary ? sim.companions.filter(c => !c.human && !c.rewardProfile).map(c => c.hero) : [],
          omens: sim.opts.omens, secrets: primary ? s.secrets : [], setPieces: primary ? s.setPieces : [],
          pilgrimage: primary ? sim.opts.pilgrimage : undefined,
          enemyKills: primary ? sim.hordeKills : undefined,
          rounds, kills, extracted: extracted && (primary || connected), difficulty: sim.opts.difficulty,
          reached: primary ? sim.round : rounds, leaderboardEligible: primary, personalRecordEligible: true, seed: sim.opts.seed,
          contractsCompleted: primary ? s.contractsCompleted : participant.credited.contracts,
          enemySilver: participant.enemySilver,
          savedValorEarned: participant.savedValorEarned,
          extractionMilestone,
          bestCombo: primary ? s.bestCombo : 0, pack: participant.session.items, salvaged: primary ? sim.salvaged : 0,
          hordeBonusXp: primary ? bonus : Math.round(participant.credited.bonusXp * .5),
          stats: primary ? { ...s, ...participant.combat } : participant.combat, codex: primary ? codex : [],
        };
        const result = bankRun(participant.profile, outcome);
        this.markDirty(participant.profile);
        if (primary) banked = result;
        const draft = draftFor(participant);
        const gold = result.goldBreakdown ?? { newRecords: result.gold ?? 0, pilgrimage: result.pilgrimage?.reward?.silver ?? 0 };
        draft.goldBreakdown = gold;
        draft.items = result.items;
        draft.currencies.silver = result.silver;
        draft.currencies.dust = result.dust;
        draft.currencies.gold = (gold.newRecords ?? 0) + (gold.difficulty ?? 0) + (gold.pilgrimage ?? 0) + (gold.market ?? 0);
        const mastery = result.masteryGains ?? { [participant.hero]: result.masteryUps };
        for (const [hero, count] of Object.entries(mastery) as [HeroId, number][]) {
          const member = this.participants.get(this.key(participant.profile, hero));
          if (!member || !count) continue;
          const currency = draftFor(member).currencies;
          currency.marks = (currency.marks ?? 0) + count;
          currency.attributePoints = (currency.attributePoints ?? 0) + count;
        }
      }
    }
    // Seal once, then retry storage only. No second XP, replay, equipment or
    // guest disconnect pass can occur between a failed save and recovery.
    this.finished = true;
    this.publishSettlement = () => {
      this.primaryBanked = banked;
      for (const [participant, draft] of drafts) {
        this.hordeReceipt?.bank(this.receiptOwner(participant), draft.currencies, draft.items, draft.goldBreakdown);
      }
    };
    return this.flushRewards();
  }
}
