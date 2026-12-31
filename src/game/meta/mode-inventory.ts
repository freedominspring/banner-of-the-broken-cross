import { HERO_IDS, type HeroId } from '../data/heroes';
import { isFirearm } from '../data/weapons';
import { CAMPAIGN_ROUTE, type StoryScene, type StoryRewardItem } from '../campaign-story';
import { MISSION_TWO_ROUTE } from '../mission-two-story';
import { isHuntReward } from '../mission-two-rewards';
import { MISSION_THREE_ROUTE } from '../mission-three-story';
import { EQUIP_SLOTS, RARITIES, slotOf, type Item, type EquipSlot } from './loot';
import { MOD_LABEL } from './mods';
import { carryCapacity } from './carry-capacity';
import type { InventoryPickupResult } from '../types';
import type { Profile } from './save';
import type { Banked } from './rewards';
import { sanitizeCarriedWeapon } from './carried-weapons';
import { hordeFirearmRule } from './horde-firearms';

export type InventoryMode = 'archive' | 'horde' | 'campaign';
export interface StoryPoint { mission: number; scene: number; beat: number }
export interface InventoryContext { mode: InventoryMode; point?: StoryPoint; runId?: string; training?: boolean; noHordeFirearms?: boolean }
export type Equipment = Partial<Record<EquipSlot, string>>;
export interface StoryWalletAttempt { id: string; replay: boolean; silver: number; point: StoryPoint; sold: string[]; legacyReleased: boolean }
export interface StoryInventory {
  items: Item[]; equipped: Equipment; silver: number;
  /** Latest legitimate per-character Campaign balance, never a replay purse. */
  canonicalSilver: number; canonicalPoint?: StoryPoint;
  canonicalEquipped: Equipment;
  attempts: Record<string, StoryWalletAttempt>; transient: Record<string, string>;
  saleCredits: Record<string, boolean>;
  /** Recovered replay gear may be kept, but cannot introduce a new sale credit. */
  recoveryOnly: Record<string, boolean>;
  origins: Record<string, StoryPoint>; kitGrants: string[];
  point?: StoryPoint; snapshots: Record<string, { point: StoryPoint; equipped: Equipment; silver: number; available: string[]; attemptId?: string }>;
  /** Compatibility for reserves already present in separated saves. Fresh
   * migration never moves the old hero purse into this field. */
  legacySilver: number; legacySilverPoint?: StoryPoint;
  initialSilver: Record<string, number>;
}
export interface HordeCarry { runId: string; capacity: number; items: Item[]; started: boolean }
// Actual ranked scores remain in profile.leaderboards. A historical receipt
// does not also need to embed the full entry plus four views of the rankings.
export type PaidRun = Omit<Banked, 'leaderboard'> & Partial<Pick<Banked, 'leaderboard'>>;
export interface CarryReceipt { hero: HeroId; items: string[]; banked?: PaidRun }
export interface ModeInventories {
  schema: 1; campaign: Record<HeroId, StoryInventory>;
  /** Unowned old campaign gear is held once until a compatible hero claims it. */
  campaignLegacy: Item[];
  horde: Partial<Record<HeroId, HordeCarry>>;
  receipts: Record<string, CarryReceipt>;
  session?: CampaignSession;
}
export const storyInventory = (): StoryInventory => ({ items: [], equipped: {}, silver: 0, canonicalSilver: 0, canonicalEquipped: {}, attempts: {}, transient: {}, saleCredits: {}, recoveryOnly: {}, origins: {}, kitGrants: [], snapshots: {}, legacySilver: 0, initialSilver: {} });
export const emptyModeInventories = (): ModeInventories => ({ schema: 1, campaign: Object.fromEntries(HERO_IDS.map(h => [h, storyInventory()])) as ModeInventories['campaign'], campaignLegacy: [], horde: {}, receipts: {} });
const owns = (it: Item, hero: HeroId) => !it.owner || it.owner === hero;
const compatible = (it: Item, hero: HeroId) => owns(it, hero) && (!it.hero || it.hero === hero);
const items = (raw: unknown): Item[] => Array.isArray(raw) ? raw.filter(it => it && typeof it.uid === 'string' && it.uid && EQUIP_SLOTS.some(slot => slotOf(slot) === it.slot)).map(it => {
  const copy = { ...it }, weapon = it.slot === 'attunement' ? sanitizeCarriedWeapon(it.weapon) : undefined;
  if (weapon) copy.weapon = weapon; else delete copy.weapon;
  const repaired: string[] = [];
  if (typeof it.name !== 'string' || !it.name.trim()) { copy.name = 'Recovered ' + it.slot; repaired.push('name'); }
  if (typeof it.rarity !== 'string' || !Object.hasOwn(RARITIES, it.rarity)) { copy.rarity = 'common'; repaired.push('rarity'); }
  for (const key of ['ilvl', 'level', 'rerolls']) if (!Number.isFinite(it[key]) || it[key] < 0) {
    copy[key] = key === 'ilvl' ? 1 : 0; repaired.push(key);
  }
  const affixes = Array.isArray(it.affixes) ? it.affixes.filter((a: unknown) => a && typeof a === 'object'
    && 'id' in a && typeof a.id === 'string' && Object.hasOwn(MOD_LABEL, a.id) && 'v' in a && Number.isFinite(a.v)) : [];
  if (!Array.isArray(it.affixes) || it.affixes.length !== affixes.length) { copy.affixes = affixes; repaired.push('bonuses'); }
  if (repaired.length) copy.recovery = { fields: repaired.join(', '), original: JSON.stringify(it) };
  return copy;
}) : [];
const pointValid = (p: any): p is StoryPoint => p && [p.mission, p.scene, p.beat].every(Number.isInteger) && p.mission >= 1 && p.mission <= 80 && p.scene >= 0 && p.scene < 1000 && p.beat >= 0 && p.beat <= 300;
const before = (a: StoryPoint, b: StoryPoint) => a.mission < b.mission || a.mission === b.mission && (a.scene < b.scene || a.scene === b.scene && a.beat <= b.beat);
const newestPoint = (a: StoryPoint, b: StoryPoint) => b.mission - a.mission || b.scene - a.scene || b.beat - a.beat;
const equipment = (raw: any): Equipment => Object.fromEntries(EQUIP_SLOTS.filter(slot => typeof raw?.[slot] === 'string').map(slot => [slot, raw[slot]]));
function unique(items: Item[]): Item[] {
  const seen = new Set<string>();
  return items.filter(item => {
    if (seen.has(item.uid)) return false;
    seen.add(item.uid);
    return true;
  });
}
const validHero = (hero: unknown): hero is HeroId => HERO_IDS.includes(hero as HeroId);
const receiptKey = (hero: HeroId, runId: string) => `${hero}:${runId}`;
const receiptFor = (data: ModeInventories, hero: HeroId, runId: string) => data.receipts[receiptKey(hero, runId)] ?? (data.receipts[runId]?.hero === hero ? data.receipts[runId] : undefined);
export function hordeRunReceipt(p: Profile, hero: HeroId, runId: string): CarryReceipt | undefined { return receiptFor(modeInventories(p), hero, runId); }

/** Preserve every run key, transfer UID and paid summary for replay safety.
 * Beyond the latest debriefs, a second copy of every weapon and commission
 * serves no purpose. Actual possessions live in the bank and carry records. */
export function compactHordeReceipts(data: ModeInventories) {
  const receipts = Object.values(data.receipts);
  let recent = 0;
  for (let i = receipts.length - 1; i >= 0; i--) {
    const receipt = receipts[i], banked = receipt.banked;
    if (!banked || ++recent <= 16) continue;
    if (banked.leaderboard || banked.items?.length || banked.commissions?.length || banked.extractionReward) {
      const { commissions, extractionReward, leaderboard, ...summary } = banked;
      receipt.banked = { ...summary, items: [] };
    }
  }
}

/** Additive schema marker: application/SAVE_VERSION and source keys stay fixed.
 * User-selected migration policy: all old hero Silver stays in Horde/Archive,
 * regardless of campaign history. New Campaign purses start at zero; balances
 * and snapshots already stored in separated saves remain story-owned. */
export function migrateModeInventories(p: Profile, raw: any) {
  const data = emptyModeInventories();
  for (const hero of HERO_IDS) {
    const saved = raw?.campaign?.[hero], story = data.campaign[hero];
    story.items = items(saved?.items); story.equipped = equipment(saved?.equipped);
    story.silver = Number.isFinite(saved?.silver) ? Math.max(0, Math.floor(saved.silver)) : 0;
    story.canonicalSilver = Number.isFinite(saved?.canonicalSilver) ? Math.max(0, Math.floor(saved.canonicalSilver)) : story.silver;
    story.canonicalEquipped = equipment(saved?.canonicalEquipped ?? saved?.equipped);
    if (pointValid(saved?.canonicalPoint)) story.canonicalPoint = { ...saved.canonicalPoint };
    story.transient = Object.fromEntries(Object.entries(saved?.transient ?? {}).filter(([, id]) => typeof id === 'string' && id.length > 0 && id.length < 180)) as StoryInventory['transient'];
    story.saleCredits = Object.fromEntries(Object.entries(saved?.saleCredits ?? {}).filter(([key, paid]) => key.length < 250 && paid === true)) as StoryInventory['saleCredits'];
    story.recoveryOnly = Object.fromEntries(Object.entries(saved?.recoveryOnly ?? {}).filter(([key, recovered]) => key.length < 250 && recovered === true)) as StoryInventory['recoveryOnly'];
    for (const [mission, attempt] of Object.entries(saved?.attempts ?? {}) as [string, any][]) if (/^\d+$/.test(mission) && typeof attempt?.id === 'string' && attempt.id && attempt.id.length < 180 && pointValid(attempt.point) && attempt.point.mission === Number(mission)) story.attempts[mission] = { id: attempt.id, replay: attempt.replay === true, silver: Number.isFinite(attempt.silver) ? Math.max(0, Math.floor(attempt.silver)) : 0, point: { ...attempt.point }, sold: Array.isArray(attempt.sold) ? [...new Set<string>(attempt.sold.filter((uid: unknown): uid is string => typeof uid === 'string'))] : [], legacyReleased: attempt.legacyReleased === true };
    story.legacySilver = Number.isFinite(saved?.legacySilver) ? Math.max(0, Math.floor(saved.legacySilver)) : 0;
    if (pointValid(saved?.legacySilverPoint)) story.legacySilverPoint = { ...saved.legacySilverPoint };
    story.initialSilver = Object.fromEntries(Object.entries(saved?.initialSilver ?? {}).filter(([id, amount]) => /^\d+$/.test(id) && typeof amount === 'number' && Number.isFinite(amount) && amount >= 0).map(([id, amount]) => [id, Math.floor(amount as number)]));
    story.origins = Object.fromEntries(Object.entries(saved?.origins ?? {}).filter(([, point]) => pointValid(point))) as StoryInventory['origins'];
    story.kitGrants = Array.isArray(saved?.kitGrants) ? [...new Set<string>(saved.kitGrants.filter((id: unknown): id is string => typeof id === 'string'))] : [];
    if (pointValid(saved?.point)) story.point = { ...saved.point };
    for (const [key, snapshot] of Object.entries(saved?.snapshots ?? {}) as [string, any][]) if (pointValid(snapshot?.point)) story.snapshots[key] = { point: { ...snapshot.point }, equipped: equipment(snapshot.equipped), silver: Number.isFinite(snapshot.silver) ? Math.max(0, Math.floor(snapshot.silver)) : 0, available: Array.isArray(snapshot.available) ? snapshot.available.filter((uid: unknown) => typeof uid === 'string') : story.items.filter(it => before(story.origins[it.uid] ?? rewardOrigin(it), snapshot.point)).map(it => it.uid), ...(typeof snapshot.attemptId === 'string' ? { attemptId: snapshot.attemptId } : {}) };
    // Compatibility with already-separated saves predating canonical wallets:
    // retain the latest story-point balance, not an earlier active replay purse.
    if (!Number.isFinite(saved?.canonicalSilver)) {
      const latest = Object.values(story.snapshots).sort((a, b) => newestPoint(a.point, b.point))[0];
      if (latest && (!story.point || before(story.point, latest.point))) { story.canonicalSilver = latest.silver; story.canonicalPoint = { ...latest.point }; story.canonicalEquipped = { ...latest.equipped }; }
      else if (story.point) story.canonicalPoint = { ...story.point };
    }
    const carry = raw?.horde?.[hero];
    if (carry && typeof carry.runId === 'string' && carry.runId) data.horde[hero] = { runId: carry.runId, capacity: carryCapacity(p), items: items(carry.items), started: carry.started !== false };
  }
  data.campaignLegacy = items(raw?.campaignLegacy);
  if (raw?.session && pointValid(raw.session.point) && ['beginning', 'continue'].includes(raw.session.start) && raw.session.profileId === p.profileId) {
    const mission = raw.session.point.mission;
    data.session = { profileId: p.profileId, id: typeof raw.session.id === 'string' && raw.session.id ? raw.session.id : `legacy-attempt-${p.profileId}-${mission}`, replay: raw.session.replay === true || p.campaign?.completed.includes(mission) === true || HERO_IDS.some(h => (data.campaign[h].canonicalPoint?.mission ?? 0) > mission), mission, start: raw.session.start, point: { ...raw.session.point }, available: Object.fromEntries(HERO_IDS.map(h => [h, Array.isArray(raw.session.available?.[h]) ? raw.session.available[h].filter((uid: unknown) => typeof uid === 'string') : []])) };
    for (const h of HERO_IDS) {
      const attempt = data.campaign[h].attempts[mission] ??= { id: data.session.id, replay: data.session.replay, silver: data.campaign[h].silver, point: { ...data.campaign[h].point ?? data.session.point }, sold: [], legacyReleased: false };
      if (attempt.id === data.session.id) attempt.replay = data.session.replay;
    }
  }
  for (const [id, receipt] of Object.entries(raw?.receipts ?? {}) as [string, any][]) if (validHero(receipt?.hero) && Array.isArray(receipt.items)) data.receipts[id.startsWith(`${receipt.hero}:`) ? id : receiptKey(receipt.hero, id)] = { hero: receipt.hero, items: receipt.items.filter((uid: unknown) => typeof uid === 'string'), ...(receipt.banked && typeof receipt.banked === 'object' ? { banked: receipt.banked } : {}) };
  compactHordeReceipts(data);
  p.inventory = data;
  p.stash = items(p.stash);
  p.equipped = Object.fromEntries(HERO_IDS.map(h => [h, equipment(p.equipped[h])])) as Profile['equipped'];
  p.market.listings = Array.isArray(p.market.listings) ? p.market.listings : [];
  p.market.stock = items(p.market.stock);
  p.market.listings = p.market.listings.map(listing => ({ ...listing, item: items([listing.item])[0] })).filter(listing => !!listing.item);
  // Story auctions are cancelled back into story storage; sold historical rows
  // are receipts, not possessions, and must never be resurrected.
  const storyListings = p.market.listings.filter(l => l.sold === undefined && l.item?.campaign);
  p.market.listings = p.market.listings.filter(l => !storyListings.includes(l));
  const legacyStory = [...p.stash.filter(it => !!it.campaign), ...storyListings.map(l => l.item)];
  p.stash = p.stash.filter(it => !it.campaign);
  for (const it of legacyStory) {
    const refs = HERO_IDS.filter(h => Object.values(p.equipped[h] ?? {}).includes(it.uid));
    const owner = validHero(it.owner) ? it.owner : refs.length === 1 ? refs[0] : undefined;
    if (owner) {
      it.owner = owner; data.campaign[owner].items.push(it);
      data.campaign[owner].origins[it.uid] ??= rewardOrigin(it);
      for (const slot of EQUIP_SLOTS) if (p.equipped[owner]?.[slot] === it.uid) data.campaign[owner].equipped[slot] = it.uid;
    } else data.campaignLegacy.push(it);
    for (const h of HERO_IDS) for (const slot of EQUIP_SLOTS) if (p.equipped[h]?.[slot] === it.uid) delete p.equipped[h][slot];
  }
  const seen = new Set<string>();
  const dedupe = (xs: Item[]) => xs.filter(it => { if (seen.has(it.uid)) return false; seen.add(it.uid); return true; });
  const recovered: Item[] = [];
  for (const h of HERO_IDS) {
    data.campaign[h].items = dedupe(data.campaign[h].items);
    const story = data.campaign[h];
    for (const it of story.items) {
      it.owner = h;
      const origin = story.origins[it.uid];
      if (!origin || origin.mission === 2 && origin.scene === 999 && origin.beat === 300 && it.campaign?.mission === 2 && isHuntReward(it.campaign.reward)) {
        story.origins[it.uid] = rewardOrigin(it);
      }
    }
  }
  if (data.session?.mission === 2) restoreHuntActions(p, data.session);
  data.campaignLegacy = dedupe(data.campaignLegacy);
  for (const h of HERO_IDS) {
    const carry = data.horde[h];
    if (carry) {
      carry.items = dedupe(carry.items);
      // Never trim an oversized old/recovered pack. New additions are blocked.
      for (const it of carry.items) it.owner ??= h;
      if (receiptFor(data, h, carry.runId)) { recovered.push(...carry.items); delete data.horde[h]; }
    }
  }
  // Carry takes precedence over an accidental stale bank copy on recovery.
  p.stash = dedupe(p.stash);
  if (recovered.length) {
    const owned = new Set(allOwnedItems(p).map(item => item.uid));
    for (const item of recovered) if (!owned.has(item.uid)) { p.stash.push(item); owned.add(item.uid); }
  }
  p.market.listings = p.market.listings.filter(l => l.sold !== undefined || dedupe(items([l.item])).length > 0);
  for (const it of p.stash) if (!it.owner) {
    const refs = HERO_IDS.filter(h => Object.values(p.equipped[h] ?? {}).includes(it.uid));
    if (refs.length === 1) it.owner = refs[0];
    else if (refs.length > 1) for (const h of refs) for (const slot of EQUIP_SLOTS) if (p.equipped[h]?.[slot] === it.uid) delete p.equipped[h][slot];
  }
  // Older Kit Chest actions could mark a weapon as an accessory. Clear only
  // the invalid reference, preserving its bank/carry location and held slot.
  for (const hero of HERO_IDS) {
    const uid = p.equipped[hero].attunement;
    if (uid && (data.horde[hero]?.items.find(it => it.uid === uid) ?? p.stash.find(it => it.uid === uid))?.weapon) {
      delete p.equipped[hero].attunement;
    }
  }
}
// Guest story gear and purses are scoped to the live visit. Serializing a
// profile during play still writes the guest's original solo inventory.
const guestCampaignInventories = new WeakMap<Profile, ModeInventories>();
/** Rendering follows the already-migrated live or guest inventory, without scanning the Archive on every frame. */
export function modeInventoriesForRendering(p: Profile): ModeInventories {
  return guestCampaignInventories.get(p) ?? p.inventory;
}
export function modeInventories(p: Profile): ModeInventories {
  const guest = guestCampaignInventories.get(p);
  if (guest) return guest;
  if (!p.inventory || p.inventory.schema !== 1 || p.stash.some(it => !!it.campaign) || p.market.listings.some(l => l.sold === undefined && !!l.item.campaign)) migrateModeInventories(p, p.inventory);
  return p.inventory;
}
export function campaignInventory(p: Profile, hero: HeroId): StoryInventory { return modeInventories(p).campaign[hero]; }
export function canonicalCampaignSilver(p: Profile, hero: HeroId) { return campaignInventory(p, hero).canonicalSilver; }
export function campaignWalletAttempt(p: Profile, hero: HeroId): StoryWalletAttempt | undefined {
  const data = modeInventories(p), session = data.session;
  const attempt = session && data.campaign[hero].attempts[session.mission];
  return attempt && attempt.id === session!.id ? attempt : undefined;
}
export function allOwnedItems(p: Profile): Item[] {
  const data = modeInventories(p);
  return [...p.stash, ...HERO_IDS.flatMap(h => data.campaign[h].items), ...data.campaignLegacy, ...Object.values(data.horde).flatMap(c => c?.items ?? []), ...p.market.listings.filter(l => l.sold === undefined).map(l => l.item)];
}
export function characterSilver(p: Profile, hero: HeroId, mode: InventoryMode = 'archive') { return mode === 'campaign' ? campaignInventory(p, hero).silver : p.heroes[hero].silver; }
export function creditCharacterSilver(p: Profile, hero: HeroId, amount: number, mode: InventoryMode = 'horde', training = false) {
  if (training || !Number.isSafeInteger(amount) || amount <= 0) return false;
  if (mode === 'campaign') { const story = campaignInventory(p, hero); story.silver += amount; if (story.point) checkpointCampaignInventory(p, hero, story.point); else if (!modeInventories(p).session?.replay) story.canonicalSilver = story.silver; } else p.heroes[hero].silver += amount;
  return true;
}
export function equipmentFor(p: Profile, hero: HeroId, mode: InventoryMode = 'archive'): Equipment { return mode === 'campaign' ? campaignInventory(p, hero).equipped : p.equipped[hero]; }
export function archiveBankItems(p: Profile, hero: HeroId): Item[] { modeInventories(p); return p.stash.filter(it => !it.campaign && owns(it, hero)); }
export function hordeCarryItems(p: Profile, hero: HeroId): Item[] { return modeInventories(p).horde[hero]?.items ?? []; }
// Legacy run snapshots are normalized on load and never limit space earned or
// purchased during an active run.
export function hordeCarryCapacity(p: Profile, _hero: HeroId) { return carryCapacity(p); }
/** Keep all permanent gear, including future-scene kit. Only unsold temporary
 * gear of the live attempt needs a slot. Other attempts can still Continue. */
export function campaignCarryCount(p: Profile, hero: HeroId, _point?: StoryPoint) {
  const story = campaignInventory(p, hero), attempt = campaignWalletAttempt(p, hero);
  const sold = new Set(attempt?.sold);
  let count = 0;
  for (const item of story.items) {
    const id = story.transient[item.uid];
    if (!id || id === attempt?.id && !sold.has(item.uid)) count++;
  }
  return count;
}
export function campaignCarryFull(p: Profile, hero: HeroId, point?: StoryPoint) { return campaignCarryCount(p, hero, point) >= carryCapacity(p); }
export function itemValidAtStoryPoint(p: Profile, hero: HeroId, it: Item, point?: StoryPoint) {
  const story = campaignInventory(p, hero), at = point ?? story.point ?? { mission: 1, scene: 0, beat: 0 };
  const origin = story.origins[it.uid] ?? rewardOrigin(it);
  const session = modeInventories(p).session;
  return compatible(it, hero) && !!it.campaign && before(origin, at)
    && (!story.transient[it.uid] || story.transient[it.uid] === session?.id)
    && !campaignWalletAttempt(p, hero)?.sold.includes(it.uid)
    && (!session || it.campaign.mission !== session.mission || session.available[hero]?.includes(it.uid) === true);
}
export function inventoryItems(p: Profile, hero: HeroId, context: InventoryContext = { mode: 'archive' }, pack: Item[] = []): Item[] {
  if (context.mode === 'campaign') return unique([...campaignInventory(p, hero).items, ...modeInventories(p).campaignLegacy, ...pack.filter(it => !!it.campaign)]).filter(it => itemValidAtStoryPoint(p, hero, it, context.point));
  if (context.mode === 'horde') {
    const carry = modeInventories(p).horde[hero];
    if (!carry || context.runId && carry.runId !== context.runId || hordeRunReceipt(p, hero, carry.runId)) return [];
    return carry.items.filter(it => !it.campaign && owns(it, hero));
  }
  // The Archive menu, kit chest and equipment previews must all see prepared
  // items. Live matches use their run-scoped context and callbacks instead.
  const prepared = modeInventories(p).horde[hero];
  return unique([...archiveBankItems(p, hero), ...(prepared && !prepared.started ? prepared.items : []), ...pack])
    .filter(it => !it.campaign && owns(it, hero));
}

export type TransferResult = { ok: true; item: Item } | { ok: false; reason: 'not-found' | 'wrong-owner' | 'campaign-item' | 'full' | 'no-run' | 'training' | 'firearms-disabled' };
/** Move, never copy. Untagged legacy gear acquires exactly one owner here. */
export function withdrawArchiveItem(p: Profile, hero: HeroId, uid: string, runId?: string): TransferResult {
  const carry = modeInventories(p).horde[hero];
  if (!carry || runId && carry.runId !== runId || hordeRunReceipt(p, hero, carry.runId)) return { ok: false, reason: 'no-run' };
  const index = p.stash.findIndex(it => it.uid === uid), it = p.stash[index];
  if (!it) return { ok: false, reason: 'not-found' };
  if (it.campaign) return { ok: false, reason: 'campaign-item' };
  if (!compatible(it, hero)) return { ok: false, reason: 'wrong-owner' };
  if (hordeFirearmRule(p) === 'disabled' && isSpawnRestricted(it)) return { ok: false, reason: 'firearms-disabled' };
  if (carry.items.length >= carryCapacity(p)) return { ok: false, reason: 'full' };
  p.stash.splice(index, 1); it.owner = hero; carry.items.push(it);
  for (const h of HERO_IDS.filter(h => h !== hero)) for (const slot of EQUIP_SLOTS) if (p.equipped[h]?.[slot] === uid) delete p.equipped[h][slot];
  return { ok: true, item: it };
}
export function depositHordeItem(p: Profile, hero: HeroId, uid: string, runId?: string): TransferResult {
  const carry = modeInventories(p).horde[hero];
  if (!carry || runId && carry.runId !== runId || hordeRunReceipt(p, hero, carry.runId)) return { ok: false, reason: 'no-run' };
  const index = carry.items.findIndex(it => it.uid === uid), it = carry.items[index];
  if (!it) return { ok: false, reason: 'not-found' };
  if (it.campaign) return { ok: false, reason: 'campaign-item' };
  if (!owns(it, hero)) return { ok: false, reason: 'wrong-owner' };
  carry.items.splice(index, 1); if (!p.stash.some(x => x.uid === uid)) p.stash.push(it);
  if (it.weapon) delete it.weapon.heldSlot;
  for (const slot of EQUIP_SLOTS) if (p.equipped[hero]?.[slot] === uid) delete p.equipped[hero][slot];
  return { ok: true, item: it };
}
const isSpawnRestricted = (item: Item) => !!item.weapon && isFirearm(item.weapon.id);

/** Match the actual start transaction, including anything prepared manually in the Archive. */
export function planHordeCarry(p: Profile, hero: HeroId) {
  const prepared = modeInventories(p).horde[hero];
  const capacity = carryCapacity(p);
  const items = (prepared?.items ?? []).filter(it => !isSpawnRestricted(it));
  const bank = p.stash.filter(it => !it.campaign && compatible(it, hero) && !isSpawnRestricted(it));
  const selectedWeapons = bank.filter(it => it.owner === hero && it.weapon?.heldSlot !== undefined)
    .sort((a, b) => a.weapon!.heldSlot! - b.weapon!.heldSlot!);
  const gear = Object.values(p.equipped[hero]).map(uid => bank.find(it => it.uid === uid)).filter((it): it is Item => !!it);
  const selected = unique([...selectedWeapons, ...gear]).filter(it => !items.some(current => current.uid === it.uid));
  const room = Math.max(0, capacity - items.length);
  items.push(...selected.slice(0, room));
  return { capacity, items, leftBehind: selected.slice(room), available: Math.max(0, capacity - items.length) };
}
export interface HordeSession { profileId: string; hero: HeroId; runId: string; capacity: number; items: Item[]; training: boolean }
export function beginHordeRun(p: Profile, hero: HeroId, options: { runId?: string; training?: boolean; withdraw?: string[]; started?: boolean } = {}): HordeSession {
  const data = modeInventories(p), runId = options.runId ?? data.horde[hero]?.runId ?? `horde-${p.profileId}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  if (options.training) return { profileId: p.profileId, hero, runId, get capacity() { return carryCapacity(p); }, items: [], training: true };
  const existing = data.horde[hero];
  if (receiptFor(data, hero, runId)) throw new Error('This Horde run has already ended');
  if (existing && existing.runId !== runId) {
    // Joining a host adopts its match ID. The guest has prepared a bag, not
    // played a separate match. Keep that bag and apply ordinary spawn rules.
    if (options.started && !existing.started && !options.withdraw) existing.runId = runId;
    else endHordeRun(p, hero, existing.runId);
  }
  const carry = data.horde[hero] ??= { runId, capacity: carryCapacity(p), items: [], started: false };
  carry.capacity = carryCapacity(p);
  if (options.started && !carry.started) {
    // Old or manually prepared loadouts may still contain firearms. Move them
    // back under the same UID so the owner can retrieve them during the run.
    for (const item of carry.items.filter(isSpawnRestricted)) depositHordeItem(p, hero, item.uid, runId);
    carry.started = true;
  }
  const selected = options.withdraw ?? planHordeCarry(p, hero).items.map(it => it.uid);
  const bankedFirearms = options.started ? new Set(p.stash.filter(isSpawnRestricted).map(it => it.uid)) : undefined;
  for (const uid of selected) if (uid && !bankedFirearms?.has(uid)) withdrawArchiveItem(p, hero, uid, runId);
  return { profileId: p.profileId, hero, runId, get capacity() { return carryCapacity(p); }, items: carry.items, training: false };
}
/** A rejected pickup stays with the caller/world; no salvage or item deletion. */
export function pickupGuard(p: Profile, hero: HeroId, item?: Item, context: Pick<InventoryContext, 'runId' | 'training' | 'noHordeFirearms'> = {}) {
  if (context.training || item && isSpawnRestricted(item) && (context.noHordeFirearms || hordeFirearmRule(p) === 'disabled')) return false;
  const carry = modeInventories(p).horde[hero];
  if (!carry || context.runId && context.runId !== carry.runId || item?.campaign || item && !owns(item, hero)) return false;
  if (item && carry.items.some(it => it.uid === item.uid)) return true;
  return carry.items.length < carryCapacity(p);
}
export function acceptHordePickup(p: Profile, hero: HeroId, item: Item, context: Pick<InventoryContext, 'runId' | 'training' | 'noHordeFirearms'> = {}): boolean {
  if (!pickupGuard(p, hero, item, context)) return false;
  const carry = modeInventories(p).horde[hero]!;
  if (carry.items.some(it => it.uid === item.uid)) return true;
  if (allOwnedItems(p).some(it => it.uid === item.uid)) return false;
  item.owner = hero; carry.items.push(item); return true;
}
export function endHordeRun(p: Profile, hero: HeroId, runId: string, pack: Item[] = [], training = false): Item[] {
  if (training) return [];
  const data = modeInventories(p), previous = receiptFor(data, hero, runId);
  if (previous) return [];
  const carry = data.horde[hero];
  if (carry && carry.runId !== runId) return [];
  const deposits = unique([...(carry?.items ?? []), ...pack]).filter(it => !it.campaign);
  const banked = new Set(p.stash.map(item => item.uid));
  for (const it of deposits) {
    it.owner ??= hero;
    if (!banked.has(it.uid)) p.stash.push(it);
  }
  if (carry) { carry.items.length = 0; delete data.horde[hero]; }
  // Keep loadout selections for the next run; all referenced equipment is now
  // physically back in this hero's unlimited Archive bank.
  data.receipts[receiptKey(hero, runId)] = { hero, items: deposits.map(it => it.uid) };
  return deposits;
}
export function recoverHordeCarry(p: Profile, startedOnly = false): Item[] { return HERO_IDS.flatMap(h => { const carry = modeInventories(p).horde[h]; return carry && (!startedOnly || carry.started) ? endHordeRun(p, h, carry.runId) : []; }); }
export function endCampaignSession(p: Profile) {
  if (guestCampaignInventories.delete(p)) return;
  const data = modeInventories(p);
  if (!data.session) return;
  for (const h of HERO_IDS) if (data.campaign[h].point) checkpointCampaignInventory(p, h, data.campaign[h].point!);
  if (data.session.replay) for (const h of HERO_IDS) {
    const story = data.campaign[h], attempt = campaignWalletAttempt(p, h);
    for (const item of story.items) if (item.campaign?.essential && story.transient[item.uid] === data.session.id && !attempt?.sold.includes(item.uid)) {
      delete story.transient[item.uid]; story.recoveryOnly[`${item.campaign.mission}:${item.campaign.reward}`] = true;
    }
  }
  delete data.session;
  for (const h of HERO_IDS) {
    const story = data.campaign[h]; story.silver = story.canonicalSilver; story.equipped = { ...story.canonicalEquipped };
    if (story.canonicalPoint) story.point = { ...story.canonicalPoint };
    else delete story.point;
  }
}

function rewardOrigin(it: Item): StoryPoint {
  const mission = it.campaign?.mission ?? 1, route = mission === 1 ? CAMPAIGN_ROUTE : mission === 2 ? MISSION_TWO_ROUTE : mission === 3 ? MISSION_THREE_ROUTE : [];
  for (let scene = 0; scene < route.length; scene++) for (let beat = 0; beat < route[scene].beats.length; beat++) {
    const b = route[scene].beats[beat];
    if (mission === 2 && b.hunt && it.campaign && isHuntReward(it.campaign.reward)) return { mission, scene, beat };
    if (b.rewardItem?.id === it.campaign?.reward || b.choice?.options.some(o => o.beats.some(b => b.rewardItem?.id === it.campaign?.reward))) return { mission, scene, beat: beat + 1 };
  }
  // Unknown provenance is kept but locked until the mission's story grants it.
  return { mission, scene: 999, beat: 300 };
}
/** Old Hunt actions wrote directly to the Archive. Repair availability for
 * existing UIDs only when this checkpoint records the same choice and action.
 * Never use lifetime reward receipts to unlock the opposite replay branch. */
function restoreHuntActions(p: Profile, session: CampaignSession) {
  const checkpoint = p.campaign?.checkpoints?.[2], hunt = checkpoint?.hunt;
  if (!checkpoint || !hunt || session.point.scene !== checkpoint.scene || session.point.beat !== checkpoint.beat) return;
  const scene = MISSION_TWO_ROUTE[checkpoint.scene];
  if (!scene?.beats[checkpoint.beat]?.hunt) return;
  const story = p.inventory.campaign[scene.hero], attempt = story.attempts[2];
  const available = session.available[scene.hero] ??= [];
  for (const action of hunt.actions) {
    if (!isHuntReward(action) || action === 'granary-latch' && hunt.choice !== 'rescue' || action === 'scout-cache' && hunt.choice !== 'scout') continue;
    const matches = story.items.filter(it => it.campaign?.mission === 2 && it.campaign.reward === action
      && (!story.transient[it.uid] || story.transient[it.uid] === session.id));
    // A previously available or sold copy already resolves this action.
    if (matches.some(it => available.includes(it.uid) || attempt?.id === session.id && attempt.sold.includes(it.uid))) continue;
    const legacy = matches.find(it => it.uid.startsWith(`m2-${action}-`));
    if (legacy) available.push(legacy.uid);
  }
}
export function receiveCampaignItem(p: Profile, hero: HeroId, it: Item, point: StoryPoint,
  options: { authoredAcquisition?: boolean } = {}): InventoryPickupResult {
  if (!pointValid(point) || !compatible(it, hero) || it.campaign && it.campaign.mission > point.mission) return 'ignored';
  const data = modeInventories(p), story = data.campaign[hero];
  const ownItem = story.items.find(item => item.uid === it.uid);
  const owned = ownItem ?? allOwnedItems(p).find(x => x.uid === it.uid);
  if (owned && !ownItem && !data.campaignLegacy.includes(owned)) return 'ignored';
  // Story rewards and kits have no pickup to return to. Preserve their
  // acquisition even for a full or old over-cap save; ordinary gear waits.
  if (!ownItem && !options.authoredAcquisition && campaignCarryFull(p, hero)) return 'full';
  if (!it.campaign) it.campaign = { mission: point.mission, reward: `drop:${it.uid}`, essential: false };
  if (owned && data.campaignLegacy.includes(owned)) data.campaignLegacy.splice(data.campaignLegacy.indexOf(owned), 1);
  const item = owned ?? it; item.owner = hero;
  const origin = story.origins[item.uid] ?? (owned && item.campaign ? rewardOrigin(item) : undefined);
  if (!story.items.some(x => x.uid === item.uid)) story.items.push(item);
  if (data.session?.replay && (!owned || story.transient[item.uid])) story.transient[item.uid] = data.session.id;
  else if (!data.session?.replay) {
    delete story.transient[item.uid];
    // Registration/equipping at a later scene is not a fresh acquisition.
    // Only the authored source grant at the original point can clear this
    // marker; an already-spent saleCredits entry still stays spent forever.
    const atSourceScene = !data.session || data.session.mission === point.mission && data.session.point.scene === point.scene;
    if (options.authoredAcquisition && atSourceScene && item.campaign?.mission === point.mission && origin && origin.mission === point.mission && origin.scene === point.scene && origin.beat === point.beat) delete story.recoveryOnly[`${item.campaign.mission}:${item.campaign.reward}`];
  }
  const attempt = campaignWalletAttempt(p, hero);
  if (attempt) attempt.sold = attempt.sold.filter(uid => uid !== item.uid);
  story.origins[item.uid] = !origin || before(point, origin) ? { ...point } : { ...origin };
  if (data.session?.mission === point.mission) { const available = data.session.available[hero] ??= []; if (!available.includes(item.uid)) available.push(item.uid); }
  return 'accepted';
}
export function grantCampaignItem(p: Profile, hero: HeroId, it: Item, point: StoryPoint, options: { authoredAcquisition?: boolean } = {}): boolean {
  return receiveCampaignItem(p, hero, it, point, options) === 'accepted';
}
/** Authored reward identity prevents duplicate items after checkpoint reloads.
 * A sold reward may be earned again by actually completing its route. */
export function grantCampaignReward(p: Profile, hero: HeroId, reward: StoryRewardItem, point: StoryPoint): Item | null {
  const story = campaignInventory(p, hero);
  const existing = [...story.items, ...modeInventories(p).campaignLegacy].find(it => (!it.owner || it.owner === hero) && it.campaign?.mission === point.mission && it.campaign.reward === reward.id);
  if (existing) return grantCampaignItem(p, hero, existing, point, { authoredAcquisition: true }) ? existing : null;
  const item: Item = { uid: `campaign-${p.profileId}-${hero}-${point.mission}-${reward.id}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`, owner: hero, name: reward.name, slot: reward.slot, rarity: 'uncommon', ilvl: 5, affixes: reward.affixes.map(a => ({ ...a })), level: 0, rerolls: 0, campaign: { mission: point.mission, reward: reward.id, essential: !!reward.essential } };
  return grantCampaignItem(p, hero, item, point, { authoredAcquisition: true }) ? item : null;
}
export interface StoryKitItem extends StoryRewardItem { equip?: EquipSlot; acquiredAtBeat?: number }
export type StoryGearScene = Pick<StoryScene, 'id' | 'hero' | 'zone' | 'beats'> & { inventoryKit?: readonly StoryKitItem[] };
/** Full authored outfit/prop kit. Scene authors may supply inventoryKit; these
 * conservative defaults use the existing scenes' clothing/prop provenance. */
export function storyKitForScene(scene: StoryGearScene): StoryKitItem[] {
  if (scene.inventoryKit) return scene.inventoryKit.map(it => ({ ...it, affixes: it.affixes.map(a => ({ ...a })) }));
  const h = scene.hero, clothing = h === 'bard' ? ['Travel robe', 'Travel boots', 'Lute strap'] : h === 'christian' ? ['Rough work clothes', 'Work boots', 'Work wraps'] : h === 'natalie' ? ['Basement work clothes', 'Quiet shoes', 'Reading wraps'] : ['Travel clothes', 'Road boots', 'Travel wraps'];
  const kit: StoryKitItem[] = [
    { id: `${h}-clothes`, name: clothing[0], slot: 'body', affixes: [] },
    { id: `${h}-feet`, name: clothing[1], slot: 'feet', affixes: [] },
    { id: `${h}-hands`, name: clothing[2], slot: 'hands', affixes: [] },
  ];
  if (h === 'bard') kit.push({ id: scene.zone === 'tavern' ? 'bard-lute' : 'bard-sheathed-sword', name: scene.zone === 'tavern' ? 'The Bard’s lute' : 'The Bard’s sheathed sword', slot: 'attunement', affixes: [], essential: true });
  if (h === 'christian' && scene.zone === 'm2-marches') kit.push({ id: 'gate-store-blade', name: 'Plain blade from the gate stores', slot: 'attunement', affixes: [], essential: true });
  if (h === 'natalie' && scene.beats.some(b => b.action === 'lothen-carry')) kit.push({ id: 'portable-lothen', name: 'Natalie’s portable Lothen', slot: 'attunement', affixes: [], essential: true });
  if (h === 'wayward') kit.push({ id: 'prince-sword', name: 'The Prince’s sword', slot: 'attunement', affixes: [], essential: true });
  return kit;
}
export interface CampaignSession { profileId: string; id: string; replay: boolean; mission: number; start: 'beginning' | 'continue'; point: StoryPoint; available: Partial<Record<HeroId, string[]>> }
export function beginCampaignSession(p: Profile, mission: number, start: 'beginning' | 'continue' = 'continue'): CampaignSession {
  endCampaignSession(p);
  const data = modeInventories(p);
  const checkpoint = start === 'continue' ? p.campaign?.checkpoints?.[mission] : undefined;
  const point = { mission, scene: checkpoint?.scene ?? 0, beat: checkpoint?.beat ?? 0 };
  const savedAttempt = checkpoint && HERO_IDS.map(h => data.campaign[h].attempts[mission]).find(a => !!a);
  const id = savedAttempt?.id ?? `story-${p.profileId}-${mission}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  // A stale forward-attempt checkpoint cannot override completed/later story
  // progress and reopen the ongoing wallet to an earlier replay.
  const restarting = start === 'beginning' && HERO_IDS.some(h => !!data.campaign[h].attempts[mission] || data.campaign[h].canonicalPoint?.mission === mission);
  const replay = restarting || savedAttempt?.replay === true || p.campaign?.completed.includes(mission) === true || HERO_IDS.some(h => (data.campaign[h].canonicalPoint?.mission ?? 0) > mission);
  const available = Object.fromEntries(HERO_IDS.map(h => [h, [] as string[]])) as CampaignSession['available'];
  data.session = { profileId: p.profileId, id, replay, mission, start, point, available };
  for (const hero of HERO_IDS) {
    const story = campaignInventory(p, hero);
    if (story.initialSilver[mission] === undefined) {
      story.initialSilver[mission] = replay ? 0 : story.canonicalSilver;
    }
    story.silver = story.initialSilver[mission]; story.equipped = replay ? {} : { ...story.canonicalEquipped }; story.point = { ...point };
    if (start === 'continue' && checkpoint) {
      const snapshot = Object.values(story.snapshots).filter(s => s.point.mission === mission && before(s.point, point) && (!s.attemptId || s.attemptId === id)).sort((a, b) => newestPoint(a.point, b.point))[0];
      if (snapshot) { story.silver = snapshot.silver; story.equipped = { ...snapshot.equipped }; available[hero] = [...snapshot.available]; }
      const attempt = story.attempts[mission];
      if (attempt?.id === id) story.silver = attempt.silver;
    }
    const prior = story.attempts[mission];
    story.attempts[mission] = { id, replay, silver: story.silver, point: { ...point }, sold: prior?.id === id ? [...prior.sold] : [], legacyReleased: prior?.id === id ? prior.legacyReleased : false };
    restoreLegacyStorySilver(story, point, story.attempts[mission]);
    if (start === 'beginning') story.kitGrants = story.kitGrants.filter(key => !key.startsWith(`campaign-kit-${mission}-`));
  }
  if (mission === 2 && checkpoint) restoreHuntActions(p, data.session);
  return data.session;
}
export function beginCampaignGuestSession(p: Profile, mission: number, point: StoryPoint): CampaignSession {
  const current = guestCampaignInventories.get(p)?.session;
  if (current?.mission === mission) return current;
  guestCampaignInventories.delete(p);
  const base = modeInventories(p);
  const solo = { ...base, campaign: structuredClone(base.campaign), campaignLegacy: structuredClone(base.campaignLegacy) };
  const available: CampaignSession['available'] = {};
  const id = `guest-${p.profileId}-${mission}`;
  for (const hero of HERO_IDS) {
    const story = solo.campaign[hero];
    story.silver = 0; story.equipped = {}; story.point = { ...point };
    story.snapshots = {}; story.kitGrants = [];
    story.legacySilver = 0;
    story.attempts[mission] = { id, replay: true, silver: 0, point: { ...point }, sold: [], legacyReleased: true };
    available[hero] = story.items.filter(item => !story.transient[item.uid] && before(story.origins[item.uid] ?? rewardOrigin(item), point)).map(item => item.uid);
  }
  solo.session = { profileId: p.profileId, id, replay: true, mission, start: 'beginning', point: { ...point }, available };
  guestCampaignInventories.set(p, solo);
  return solo.session;
}
export function applyCampaignSceneGear(p: Profile, scene: StoryGearScene, point: StoryPoint): Item[] {
  const data = modeInventories(p), story = campaignInventory(p, scene.hero), key = `${point.mission}:${point.scene}:${point.beat}`;
  const snapshot = story.snapshots[key];
  const returning = data.session?.start !== 'beginning' && (!snapshot?.attemptId || snapshot.attemptId === data.session?.id) ? snapshot : undefined;
  const changedMission = story.point?.mission !== point.mission;
  const entered = changedMission || story.point?.scene !== point.scene;
  if (changedMission && story.point) checkpointCampaignInventory(p, scene.hero, story.point);
  if (changedMission) { story.silver = story.initialSilver[point.mission] ?? story.canonicalSilver; story.equipped = {}; }
  story.point = { ...point };
  if (returning && entered) { story.equipped = { ...returning.equipped }; story.silver = campaignWalletAttempt(p, scene.hero)?.silver ?? returning.silver; }
  restoreLegacyStorySilver(story, point, campaignWalletAttempt(p, scene.hero));
  if (data.session) data.session.point = { ...point };
  const kit = storyKitForScene(scene);
  for (const spec of kit) {
    const uid = `campaign-kit-${point.mission}-${scene.id}-${scene.hero}-${spec.id}`;
    // The Lothen becomes portable at the carry beat, not on entering basement.
    const carryBeat = spec.id === 'portable-lothen' ? scene.beats.findIndex(b => b.action === 'lothen-carry') : -1;
    const acquiredAt = spec.acquiredAtBeat ?? (carryBeat >= 0 ? carryBeat + 1 : 0);
    if (point.beat < acquiredAt) continue;
    const grantedNow = !story.kitGrants.includes(uid);
    if (grantedNow) {
      const it: Item = { uid, name: spec.name, owner: scene.hero, slot: spec.slot, rarity: 'common', ilvl: 1, level: 0, rerolls: 0, affixes: spec.affixes.map(a => ({ ...a })), campaign: { mission: point.mission, reward: spec.id, essential: !!spec.essential } };
      if (grantCampaignItem(p, scene.hero, it, { ...point, beat: acquiredAt }, { authoredAcquisition: true })) story.kitGrants.push(uid);
    }
    const slot = spec.equip ?? (spec.slot === 'relic' ? 'relic1' : spec.slot);
    const equipped = story.items.find(it => it.uid === story.equipped[slot]);
    const valid = equipped && itemValidAtStoryPoint(p, scene.hero, equipped, point);
    const required = spec.essential && (grantedNow || entered && !returning);
    // An empty slot after a grant can be a deliberate Unequip. Only issue
    // that scene's defaults once, while retaining authored entry requirements.
    if ((grantedNow && !valid || required) && story.items.some(it => it.uid === uid && itemValidAtStoryPoint(p, scene.hero, it, point))) story.equipped[slot] = uid;
  }
  for (const slot of EQUIP_SLOTS) {
    const it = story.items.find(it => it.uid === story.equipped[slot]);
    if (!it || !itemValidAtStoryPoint(p, scene.hero, it, point)) delete story.equipped[slot];
  }
  checkpointCampaignInventory(p, scene.hero, point);
  return inventoryItems(p, scene.hero, { mode: 'campaign', point });
}
export function checkpointCampaignInventory(p: Profile, hero: HeroId, point: StoryPoint) {
  const story = campaignInventory(p, hero); story.point = { ...point };
  const session = modeInventories(p).session;
  const available = session?.mission === point.mission ? [...(session.available[hero] ?? [])] : story.items.filter(it => before(story.origins[it.uid] ?? rewardOrigin(it), point)).map(it => it.uid);
  story.snapshots[`${point.mission}:${point.scene}:${point.beat}`] = { point: { ...point }, equipped: { ...story.equipped }, silver: story.silver, available, ...(session ? { attemptId: session.id } : {}) };
  const attempt = campaignWalletAttempt(p, hero);
  if (attempt) { attempt.silver = story.silver; attempt.point = { ...point }; }
  if (!session?.replay) { story.canonicalSilver = story.silver; story.canonicalPoint = { ...point }; story.canonicalEquipped = { ...story.equipped }; }
}
function restoreLegacyStorySilver(story: StoryInventory, point: StoryPoint, attempt?: StoryWalletAttempt) {
  if (story.legacySilver && story.legacySilverPoint && before(story.legacySilverPoint, point) && !attempt?.legacyReleased) {
    story.silver += story.legacySilver;
    if (attempt) attempt.legacyReleased = true;
    if (!attempt?.replay) story.legacySilver = 0;
  }
}
