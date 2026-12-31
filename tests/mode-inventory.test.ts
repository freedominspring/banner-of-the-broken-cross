import { describe, expect, it, vi } from 'vitest';
import { HERO_IDS } from '../src/game/data/heroes';
import { CAMPAIGN_ROUTE } from '../src/game/campaign-story';
import { MISSION_TWO_ROUTE } from '../src/game/mission-two-story';
import { campaignDefinition } from '../src/game/campaign';
import { newProfile, migrate, exportProfile, importProfile } from '../src/game/meta/save';
import type { Item } from '../src/game/meta/loot';
import { buyCarryCapacity, carryCapacity, carryCapacityUpgrade } from '../src/game/meta/carry-capacity';
import { grantCharacterXp, wardenXpToNext } from '../src/game/meta/progression';
import { bankRun } from '../src/game/meta/rewards';
import { CampaignRewards } from '../src/game/meta/campaign-rewards';
import { RewardRecipients } from '../src/game/meta/reward-recipients';
import { sellItem, listItem, marketTick } from '../src/game/meta/market';
import { runMods, equippedItems, simOptionsFor } from '../src/game/meta/loadout';
import {
  allOwnedItems, campaignInventory, characterItems, characterSilver, creditCharacterSilver,
  equipCharacterItem, buyCampaignItem, sellCharacterItem, exchangeSilver,
  beginHordeRun, endHordeRun, hordeCarryItems, hordeCarryCapacity, withdrawArchiveItem,
  depositHordeItem, acceptHordePickup, pickupGuard, recoverHordeCarry,
  beginCampaignSession, applyCampaignSceneGear, checkpointCampaignInventory,
  grantCampaignItem, grantCampaignReward, itemValidAtStoryPoint,
  hordeRunReceipt, campaignCarryCount, endCampaignSession,
} from '../src/game/meta/character-inventory';

const gear = (uid: string, extra: Partial<Item> = {}): Item => ({ uid, name: uid, slot: 'hands', rarity: 'common', ilvl: 5, level: 0, rerolls: 0, affixes: [], ...extra });
const point = { mission: 1, scene: 0, beat: 0 };
const storyGear = (uid: string, extra: Partial<Item> = {}) => gear(uid, { campaign: { mission: 1, reward: uid, essential: false }, ...extra });
const outcome = (runId: string, pack: Item[] = []) => ({ hero: 'christian' as const, runId, pack, rounds: 3, kills: 12, extracted: false, difficulty: 'warden', bestCombo: 3, salvaged: 0 });
const uids = (p: ReturnType<typeof newProfile>) => allOwnedItems(p).map(it => it.uid).sort();

describe('Campaign inventory across checkpoints and replay attempts', () => {
  it('keeps a deliberately empty slot on refresh and Continue after receiving a scene kit', () => {
    const p = newProfile(), scene = CAMPAIGN_ROUTE.findIndex(s => s.hero === 'christian'), at = { ...point, scene };
    beginCampaignSession(p, 1, 'beginning');
    applyCampaignSceneGear(p, CAMPAIGN_ROUTE[scene], at);
    const story = campaignInventory(p, 'christian');
    expect(story.equipped.hands).toBeTruthy();
    delete story.equipped.hands;
    applyCampaignSceneGear(p, CAMPAIGN_ROUTE[scene], at);
    expect(story.equipped.hands).toBeUndefined();
    p.campaign!.checkpoints = { 1: { scene, beat: 0 } };
    const q = importProfile(exportProfile(p))!;
    beginCampaignSession(q, 1, 'continue');
    applyCampaignSceneGear(q, CAMPAIGN_ROUTE[scene], at);
    expect(campaignInventory(q, 'christian').equipped.hands).toBeUndefined();
  });
  it('counts only unsold purchases from the active replay and keeps locked permanent items counted', () => {
    const p = newProfile(), context = { mode: 'campaign' as const, point };
    grantCampaignItem(p, 'bard', gear('later'), { ...point, scene: 2 });
    p.campaign!.completed = [1]; p.campaign!.checkpoints = { 1: { scene: 0, beat: 0 } };
    beginCampaignSession(p, 1, 'beginning'); creditCharacterSilver(p, 'bard', 120, 'campaign');
    expect(buyCampaignItem(p, 'bard', 'work-wrap', point)).toBe(true);
    expect(campaignCarryCount(p, 'bard')).toBe(2);
    const [first] = characterItems(p, 'bard', [], context);
    expect(sellCharacterItem(p, 'bard', first.uid, false, [], context)).toBe(true);
    expect(campaignCarryCount(p, 'bard')).toBe(1);
    expect(buyCampaignItem(p, 'bard', 'work-wrap', point)).toBe(true);
    endCampaignSession(p);
    expect(campaignCarryCount(p, 'bard')).toBe(1);
    const q = importProfile(exportProfile(p))!;
    beginCampaignSession(q, 1, 'continue');
    expect(campaignCarryCount(q, 'bard')).toBe(2);
    expect(characterItems(q, 'bard', [], context)).toHaveLength(1);
    beginCampaignSession(q, 1, 'beginning');
    expect(campaignCarryCount(q, 'bard')).toBe(1);
    expect(characterItems(q, 'bard', [], context)).toEqual([]);
  });
  it('recovers old Hunt records only for matching checkpoint actions, preserving branch choice and UIDs', () => {
    const p = newProfile(), story = campaignInventory(p, 'christian');
    const scene = MISSION_TWO_ROUTE.findIndex(s => s.beats.some(b => b.hunt));
    const beat = MISSION_TWO_ROUTE[scene].beats.findIndex(b => b.hunt);
    const actions = ['granary-latch', 'chapel-pages', 'scout-cache'];
    p.campaign!.checkpoints = { 2: { scene, beat, hunt: { actions, choice: 'rescue', cleared: [], defeated: false, checkpoint: [0, 5] } } };
    for (const reward of actions) {
      const item = gear('m2-' + reward + '-old', { slot: 'attunement', owner: 'christian', campaign: { mission: 2, reward, essential: reward === 'chapel-pages' } });
      story.items.push(item); story.origins[item.uid] = { mission: 2, scene: 999, beat: 300 };
    }
    const q = importProfile(exportProfile(p))!;
    const visible = () => characterItems(q, 'christian', [], { mode: 'campaign' }).map(it => it.uid);
    for (let i = 0; i < 2; i++) {
      beginCampaignSession(q, 2, 'continue');
      expect(visible()).toEqual(['m2-granary-latch-old', 'm2-chapel-pages-old']);
      expect(campaignInventory(q, 'christian').items).toHaveLength(3);
    }
    beginCampaignSession(q, 2, 'beginning'); expect(visible()).toEqual([]);
  });
});

describe('lossless mode inventory migration', () => {
  it('preserves legacy source keys, shared XP/levels, Gold and each possession once', () => {
    const raw = newProfile(1) as any; delete raw.inventory;
    raw.heroes.christian.level = 4; raw.heroes.christian.xp = 123; raw.heroes.christian.silver = 77;
    raw.stash = [gear('neutral'), gear('owned', { owner: 'natalie' }), storyGear('old-story', { owner: 'christian' }), storyGear('unowned-story')];
    raw.equipped.christian.hands = 'old-story';
    const source = JSON.stringify(raw), p = migrate(raw);
    expect(JSON.stringify(raw)).toBe(source);
    expect(uids(p)).toEqual(['neutral', 'old-story', 'owned', 'unowned-story']);
    expect(p.stash.map(it => it.uid)).toEqual(['neutral', 'owned']);
    expect(campaignInventory(p, 'christian').items[0].uid).toBe('old-story');
    expect(p.inventory.campaignLegacy.map(it => it.uid)).toEqual(['unowned-story']);
    expect(p.equipped.christian.hands).toBeUndefined();
    expect(campaignInventory(p, 'christian').equipped.hands).toBe('old-story');
    expect(p.heroes.christian).toMatchObject({ level: 4, xp: 123, silver: 77 });
    expect(campaignInventory(p, 'christian').silver).toBe(0); expect(campaignInventory(p, 'christian').legacySilver).toBe(0);
    expect(p.silver).toBe(250);
    expect(migrate(JSON.parse(JSON.stringify(p)))).toEqual(p);
    expect(importProfile(exportProfile(p))).toEqual(p);
  });
  it('keeps a Horde-only legacy purse in Horde and never clones neutral gear per hero', () => {
    const raw = newProfile(2) as any; delete raw.inventory;
    raw.stash = [gear('shared')]; raw.heroes.natalie.silver = 31;
    raw.equipped.christian.hands = 'shared'; raw.equipped.natalie.hands = 'shared';
    const p = migrate(raw);
    expect(uids(p)).toEqual(['shared']); expect(p.stash[0].owner).toBeUndefined();
    expect(p.heroes.natalie.silver).toBe(31); expect(campaignInventory(p, 'natalie').silver).toBe(0);
    for (const h of HERO_IDS) expect(Object.values(p.equipped[h])).not.toContain('shared');
    expect(equipCharacterItem(p, 'natalie', p.stash[0])).toBe(true);
    expect(characterItems(p, 'christian')).toEqual([]); expect(p.stash[0].owner).toBe('natalie');
  });
  it.each([
    { completed: [1, 2] },
    { completed: [], rewarded: ['christian:mission-1-reward'] },
    { completed: [1, 2], checkpoints: { 3: { scene: 15, beat: 2 } } },
  ])('keeps every old purse in Horde/Archive despite campaign history %j', campaign => {
    const raw = newProfile(2) as any; delete raw.inventory; raw.campaign = campaign; raw.silver = 817;
    HERO_IDS.forEach((hero, index) => { raw.heroes[hero].silver = 77 + index; });
    raw.stash = [gear('neutral-legacy'), storyGear('tagged-legacy', { owner: 'natalie' })];
    const p = migrate(raw);
    expect(p.silver).toBe(817); expect(uids(p)).toEqual(['neutral-legacy', 'tagged-legacy']);
    HERO_IDS.forEach((hero, index) => {
      expect(p.heroes[hero].silver).toBe(77 + index);
      expect(campaignInventory(p, hero)).toMatchObject({ silver: 0, legacySilver: 0, initialSilver: {}, snapshots: {} });
      expect(campaignInventory(p, hero).legacySilverPoint).toBeUndefined();
    });
    expect(p.stash.map(it => it.uid)).toEqual(['neutral-legacy']);
    expect(campaignInventory(p, 'natalie').items.map(it => it.uid)).toEqual(['tagged-legacy']);
    beginCampaignSession(p, 1, 'beginning'); creditCharacterSilver(p, 'natalie', 13, 'campaign');
    expect(campaignInventory(p, 'natalie').silver).toBe(13); expect(p.heroes.natalie.silver).toBe(raw.heroes.natalie.silver); expect(p.silver).toBe(817);
    expect(importProfile(exportProfile(p))).toEqual(p);
  });
  it('preserves already-separated campaign balances, initial purses and checkpoint snapshots', () => {
    const p = newProfile(); p.silver = 817; p.heroes.christian.silver = 77;
    beginCampaignSession(p, 1, 'beginning'); creditCharacterSilver(p, 'christian', 31, 'campaign');
    grantCampaignItem(p, 'christian', storyGear('separated-story'), { mission: 1, scene: 2, beat: 3 });
    checkpointCampaignInventory(p, 'christian', { mission: 1, scene: 2, beat: 3 });
    p.campaign!.checkpoints = { 1: { scene: 2, beat: 3 } };
    const story = campaignInventory(p, 'christian'); story.initialSilver[2] = 31;
    // Keep reading an already-existing separated reserve for export compatibility;
    // it is never replenished from the old Horde purse by this migration.
    story.legacySilver = 9; story.legacySilverPoint = { mission: 3, scene: 0, beat: 0 };
    const loaded = importProfile(exportProfile(p))!;
    expect(loaded.heroes.christian.silver).toBe(77); expect(loaded.silver).toBe(817);
    expect(campaignInventory(loaded, 'christian')).toEqual(story);
    beginCampaignSession(loaded, 1, 'continue');
    expect(campaignInventory(loaded, 'christian').silver).toBe(31); expect(campaignInventory(loaded, 'christian').legacySilver).toBe(9);
    expect(loaded.heroes.christian.silver).toBe(77); expect(uids(loaded)).toEqual(['separated-story']);
  });
  it('moves pending story auctions back to story storage without resurrecting sold items', () => {
    const raw = newProfile(1) as any; delete raw.inventory;
    raw.market.listings = [
      { item: storyGear('listed-story', { owner: 'bard' }), ask: 10, listedTick: 0, bids: [] },
      { item: storyGear('sold-story'), ask: 10, listedTick: 0, bids: [], sold: 10 },
      { item: gear('neutral-listing'), ask: 10, listedTick: 0, bids: [] },
    ];
    const p = migrate(raw);
    expect(uids(p)).toEqual(['listed-story', 'neutral-listing']);
    expect(p.market.listings.map(l => l.item.uid)).toEqual(['sold-story', 'neutral-listing']);
  });
  it('keeps an old carry, opens its expanded space, and resolves stale bank copies by UID', () => {
    const p = newProfile(); beginHordeRun(p, 'christian', { runId: 'interrupted' });
    p.inventory.horde.christian!.items = Array.from({ length: 10 }, (_, i) => gear(`carry-${i}`, { owner: 'christian' }));
    p.stash.push(gear('carry-0'));
    const loaded = importProfile(exportProfile(p))!;
    expect(hordeCarryItems(loaded, 'christian')).toHaveLength(10); expect(loaded.stash).toHaveLength(0);
    expect(pickupGuard(loaded, 'christian')).toBe(true);
    expect(recoverHordeCarry(loaded)).toHaveLength(10); expect(loaded.stash).toHaveLength(10);
    expect(recoverHordeCarry(loaded)).toEqual([]);
  });
  it('recovers receipt-marked carry atomically, without losing or duplicating items', () => {
    const p = newProfile(); beginHordeRun(p, 'christian', { runId: 'receipt' });
    acceptHordePickup(p, 'christian', gear('kept'));
    p.inventory.receipts.receipt = { hero: 'christian', items: ['kept'] };
    const loaded = importProfile(exportProfile(p))!;
    expect(uids(loaded)).toEqual(['kept']); expect(loaded.stash[0].owner).toBe('christian');
    expect(hordeCarryItems(loaded, 'christian')).toEqual([]);
    expect(importProfile(exportProfile(loaded))).toEqual(loaded);
  });
  it('uses the current Mission Three definition for checkpoint bounds and preserves bounded new mission state', () => {
    const lastScene = campaignDefinition(3)!.stages.length - 1;
    const p = migrate({ campaign: { completed: [1, 2], checkpoints: { 3: { scene: lastScene, beat: 2, veil: { lit: true, charge: 44, discoveries: ['signal'], unsafe: Infinity } } } } });
    expect(p.campaign!.checkpoints![3]).toEqual({ scene: lastScene, beat: 2, veil: { lit: true, charge: 44, discoveries: ['signal'] } });
    expect(migrate({ campaign: { checkpoints: { 3: { scene: lastScene + 1, beat: 0 } } } }).campaign?.checkpoints?.[3]).toBeUndefined();
  });
});

describe('permanent carry capacity', () => {
  it('opens slots on Warden level-up and saves five profile-funded upgrades', () => {
    const profile = newProfile(), other = newProfile();
    expect(carryCapacity(profile)).toBe(1000);
    grantCharacterXp(profile, 'christian', wardenXpToNext(1));
    expect(profile.rank).toBe(2);
    expect(carryCapacity(profile)).toBe(1010);
    const stableUpdated = profile.updated;
    profile.silver = 199;
    expect(buyCarryCapacity(profile)).toBe(false);
    profile.silver = 5200;
    const before = profile.silver;
    expect(buyCarryCapacity(profile, draft => {
      draft.updated += 1;
      throw new Error('storage unavailable');
    })).toBe(false);
    expect(profile).toMatchObject({ silver: before, carryCapacityTiers: 0, updated: stableUpdated });
    expect(carryCapacity(profile)).toBe(1010);
    for (const [index, cost] of [200, 400, 800, 1400, 2400].entries()) {
      expect(carryCapacityUpgrade(profile)).toEqual({ slots: 100, cost });
      const priorGold = profile.silver;
      expect(buyCarryCapacity(profile)).toBe(true);
      expect(profile.silver).toBe(priorGold - cost);
      expect(carryCapacity(profile)).toBe(1010 + 100 * (index + 1));
    }
    expect(carryCapacityUpgrade(profile)).toBeUndefined();
    expect(buyCarryCapacity(profile)).toBe(false);
    expect(carryCapacity(importProfile(exportProfile(profile))!)).toBe(1510);
    expect(carryCapacity(other)).toBe(1000);
  });

  it('recovers the entire older over-cap Horde carry and leaves prepared gear intact through export', () => {
    const profile = newProfile();
    const running = beginHordeRun(profile, 'christian', { runId: 'old-active', started: true });
    const prepared = beginHordeRun(profile, 'natalie', { runId: 'old-prepared' });
    running.items.push(...Array.from({ length: 1004 }, (_, i) => gear(`old-${i}`, { owner: 'christian' })));
    prepared.items.push(gear('prepared', { owner: 'natalie' }));
    profile.inventory.horde.christian!.capacity = 8;
    profile.inventory.horde.natalie!.capacity = 12;
    const old = structuredClone(profile) as Partial<typeof profile>;
    delete old.carryCapacityTiers;

    const restored = importProfile(exportProfile(migrate(old)))!;
    expect(hordeCarryCapacity(restored, 'christian')).toBe(1000);
    expect(hordeCarryItems(restored, 'christian')).toHaveLength(1004);
    expect(acceptHordePickup(restored, 'christian', gear('extra'))).toBe(false);
    expect(recoverHordeCarry(restored, true)).toHaveLength(1004);
    expect(recoverHordeCarry(restored, true)).toEqual([]);
    expect(restored.stash).toHaveLength(1004);
    expect(hordeRunReceipt(restored, 'christian', 'old-active')?.items).toHaveLength(1004);
    expect(hordeCarryItems(restored, 'natalie').map(item => item.uid)).toEqual(['prepared']);
  });

  it('holds Campaign purchases and ordinary drops at the cap while granting essential story gear', () => {
    const profile = newProfile(), hero = 'bard';
    const story = campaignInventory(profile, hero);
    expect(grantCampaignItem(profile, hero, gear('existing'), point)).toBe(true);
    story.items.push(...Array.from({ length: 999 }, (_, i) => storyGear(`story-${i}`, { owner: hero })));
    creditCharacterSilver(profile, hero, 100, 'campaign');
    const drop = gear('ordinary');
    expect(buyCampaignItem(profile, hero, 'work-wrap', point)).toBe(false);
    expect(characterSilver(profile, hero, 'campaign')).toBe(100);
    expect(grantCampaignItem(profile, hero, drop, point)).toBe(false);
    expect(drop.campaign).toBeUndefined();
    expect(grantCampaignItem(profile, hero, story.items[0], point)).toBe(true);
    const essential = grantCampaignReward(profile, hero, { id: 'essential-gear', name: 'Essential Gear', slot: 'hands', affixes: [], essential: true }, point);
    expect(essential?.campaign?.essential).toBe(true);
    expect(story.items).toHaveLength(1001);
    expect(buyCarryCapacity(profile)).toBe(true);
    expect(grantCampaignItem(profile, hero, drop, point)).toBe(true);
    expect(buyCampaignItem(profile, hero, 'work-wrap', point)).toBe(true);
    expect(characterSilver(profile, hero, 'campaign')).toBe(80);
    expect(story.items).toHaveLength(1003);
  });
});

describe('finite Horde carry and unlimited owned Archive bank', () => {
  it.each([[1, 1000], [15, 1140], [30, 1290]])('Rank %i has %i slots, including equipment', (rank, capacity) => {
    const p = newProfile(); p.rank = rank;
    p.stash = Array.from({ length: capacity + 20 }, (_, i) => gear(`bank-${i}`, { owner: 'christian' }));
    p.equipped.christian.hands = 'bank-0';
    const session = beginHordeRun(p, 'christian', { runId: 'limit' });
    expect(session.items.map(it => it.uid)).toEqual(['bank-0']);
    expect(hordeCarryCapacity(p, 'christian')).toBe(capacity);
    for (let i = 1; i < capacity; i++) expect(withdrawArchiveItem(p, 'christian', `bank-${i}`).ok).toBe(true);
    expect(withdrawArchiveItem(p, 'christian', `bank-${capacity}`)).toEqual({ ok: false, reason: 'full' });
    const rejected = gear('new-drop'); expect(acceptHordePickup(p, 'christian', rejected)).toBe(false);
    expect(rejected.owner).toBeUndefined(); expect(uids(p)).toHaveLength(capacity + 20);
    expect(equippedItems(p, 'christian', { mode: 'horde' }).map(it => it.uid)).toEqual(['bank-0']);
    expect(depositHordeItem(p, 'christian', 'bank-0').ok).toBe(true);
    expect(p.equipped.christian.hands).toBeUndefined(); expect(acceptHordePickup(p, 'christian', rejected)).toBe(true);
    expect(uids(p)).toHaveLength(capacity + 21);
  });
  it('withdraws/deposits a single physical item and preserves owner isolation', () => {
    const p = newProfile(); p.stash = [gear('neutral'), gear('natalie', { owner: 'natalie' })];
    beginHordeRun(p, 'christian', { runId: 'one', withdraw: [] });
    expect(withdrawArchiveItem(p, 'christian', 'neutral').ok).toBe(true);
    expect(p.stash.map(it => it.uid)).toEqual(['natalie']);
    expect(withdrawArchiveItem(p, 'christian', 'natalie')).toEqual({ ok: false, reason: 'wrong-owner' });
    expect(depositHordeItem(p, 'christian', 'neutral').ok).toBe(true);
    expect(depositHordeItem(p, 'christian', 'neutral').ok).toBe(false);
    expect(p.stash.find(it => it.uid === 'neutral')!.owner).toBe('christian'); expect(uids(p)).toEqual(['natalie', 'neutral']);
    expect(withdrawArchiveItem(p, 'christian', 'neutral', 'stale').ok).toBe(false);
  });
  it.each(['dead', 'extracted', 'abandoned', 'exit'] as const)('banks all carry exactly once on %s, including equipped items and across reload', endReason => {
    const p = newProfile(); p.stash.push(gear('starting', { owner: 'christian' })); p.equipped.christian.hands = 'starting';
    const session = beginHordeRun(p, 'christian', { runId: `end-${endReason}` });
    acceptHordePickup(p, 'christian', gear('loot')); equipCharacterItem(p, 'christian', hordeCarryItems(p, 'christian')[1], undefined, { mode: 'horde' });
    const r = { ...outcome(session.runId, session.items), endReason, extracted: endReason === 'extracted' };
    const banked = bankRun(p, r); expect(banked.items.map(it => it.uid).sort()).toEqual(['loot', 'starting']);
    expect(uids(p)).toEqual(['loot', 'starting']); expect(p.inventory.horde.christian).toBeUndefined();
    expect(p.equipped.christian.hands).toBe('loot');
    const loaded = importProfile(exportProfile(p))!, before = JSON.stringify(loaded);
    const repeated = bankRun(loaded, { ...r, pack: [gear('loot')] }), receipt = hordeRunReceipt(loaded, 'christian', session.runId)!.banked!;
    expect({ xp: repeated.xp, silver: repeated.silver, items: repeated.items, record: repeated.record })
      .toEqual({ xp: receipt.xp, silver: receipt.silver, items: receipt.items, record: receipt.record });
    expect(repeated.secrets).toEqual([]); expect(repeated.skins).toEqual([]);
    expect(JSON.stringify(loaded)).toBe(before);
  });
  it('can bank gear before rewards, and repeated legacy calls with the same outcome cannot duplicate rewards', () => {
    const p = newProfile(); beginHordeRun(p, 'christian', { runId: 'first' }); acceptHordePickup(p, 'christian', gear('kept'));
    expect(endHordeRun(p, 'christian', 'first').map(it => it.uid)).toEqual(['kept']);
    expect(bankRun(p, outcome('first')).items.map(it => it.uid)).toEqual(['kept']);
    const r = { ...outcome('unused'), runId: undefined }; bankRun(p, r); const before = JSON.stringify(p); bankRun(p, r); expect(JSON.stringify(p)).toBe(before);
  });
  it.each([true, false])('does not reannounce secret/skin/delivery rewards on repeated banking (explicit run id: %s)', explicit => {
    const p = newProfile(), r = { ...outcome('notice-once'), runId: explicit ? 'notice-once' : undefined, rounds: 8, kills: 100, secrets: ['dispersed', 'strip_library'] };
    const first = bankRun(p, r), before = JSON.stringify(p);
    expect(first.secrets).toEqual(['dispersed', 'strip_library']);
    const repeated = bankRun(p, r);
    expect(repeated.secrets).toEqual([]); expect(repeated.skins).toEqual([]); expect(repeated.challenges).toEqual([]); expect(repeated.recruited).toEqual([]); expect(repeated.commissions).toEqual([]);
    expect(repeated.xp).toBe(first.xp); expect(repeated.silver).toBe(first.silver); expect(JSON.stringify(p)).toBe(before);
    expect(first.secrets).toEqual(['dispersed', 'strip_library']);
    if (explicit) {
      const loaded = importProfile(exportProfile(p))!, snapshot = JSON.stringify(loaded);
      expect(bankRun(loaded, { ...r }).secrets).toEqual([]); expect(JSON.stringify(loaded)).toBe(snapshot);
      expect(hordeRunReceipt(loaded, 'christian', 'notice-once')!.banked!.secrets).toEqual(first.secrets);
    }
  });
  it('preserves prepared carry when beginning a run and safely recovers it before a different run', () => {
    const p = newProfile(); p.stash.push(gear('prepared')); beginHordeRun(p, 'christian', { runId: 'prepared', withdraw: [] }); withdrawArchiveItem(p, 'christian', 'prepared');
    expect(beginHordeRun(p, 'christian').runId).toBe('prepared');
    beginHordeRun(p, 'christian', { runId: 'next', withdraw: [] });
    expect(p.stash.map(it => it.uid)).toEqual(['prepared']); expect(hordeRunReceipt(p, 'christian', 'prepared')!.items).toEqual(['prepared']);
  });
  it('expands prepared carry after shared rank progression without shrinking or deleting items', () => {
    const p = newProfile(); beginHordeRun(p, 'christian', { runId: 'ranked-carry' });
    expect(hordeCarryCapacity(p, 'christian')).toBe(1000); p.rank = 15;
    expect(beginHordeRun(p, 'christian').capacity).toBe(1140); p.rank = 30;
    expect(beginHordeRun(p, 'christian').capacity).toBe(1290);
  });
  it('training creates no inventory, currency, XP, stats, market or leaderboard rewards', () => {
    const p = newProfile(); p.stash.push(gear('real')); p.equipped.christian.hands = 'real';
    const before = JSON.stringify(p); const session = beginHordeRun(p, 'christian', { training: true });
    expect(acceptHordePickup(p, 'christian', gear('training'), session)).toBe(false);
    expect(bankRun(p, { ...outcome(session.runId, [gear('training')]), training: true }).xp).toBe(0);
    const campaign = new CampaignRewards(p, true); expect(campaign.award('training', 'christian', 'Training', 500)).toBeNull(); campaign.finish('christian', true, [storyGear('fake')], 30);
    expect(JSON.stringify(p)).toBe(before);
  });
});

describe('campaign economy, story provenance and checkpoint kits', () => {
  it('keeps mode purses separate and cannot fund campaign or exchange campaign Silver into Gold', () => {
    const p = newProfile(); p.heroes.christian.silver = 500; p.silver = 10000;
    expect(buyCampaignItem(p, 'christian', 'work-wrap')).toBe(false);
    creditCharacterSilver(p, 'christian', 100, 'campaign');
    expect(exchangeSilver(p, 'christian', 10, 'campaign')).toBe(false); expect(p.silver).toBe(10000);
    expect(buyCampaignItem(p, 'christian', 'work-wrap', point)).toBe(true);
    const bought = campaignInventory(p, 'christian').items[0];
    expect(characterItems(p, 'christian')).not.toContain(bought); expect(characterSilver(p, 'christian', 'campaign')).toBe(80);
    expect(p.heroes.christian.silver).toBe(500);
    expect(sellItem(p, bought.uid, 1, true)).toBe(0); p.rank = 10; expect(listItem(p, bought.uid, 10, true)).toBe(false);
    expect(sellCharacterItem(p, 'christian', bought.uid, false, [], { mode: 'campaign', point })).toBe(true);
    expect(characterSilver(p, 'christian', 'campaign')).toBeGreaterThan(80); expect(p.heroes.christian.silver).toBe(500);
    expect(exchangeSilver(p, 'christian', 10)).toBe(true); expect(p.silver).toBe(10010);
  });
  it('story/Horde equipment do not affect the other mode, while XP, levels, attributes and skills are shared', () => {
    const p = newProfile(), horde = gear('horde', { owner: 'christian', affixes: [{ id: 'meleeDmg', v: .5 }] });
    p.stash.push(horde); equipCharacterItem(p, 'christian', horde);
    const story = storyGear('story', { owner: 'christian', affixes: [{ id: 'magicDmg', v: .25 }] }); grantCampaignItem(p, 'christian', story, point); equipCharacterItem(p, 'christian', story, undefined, { mode: 'campaign', point });
    expect(runMods(p, 'christian', { mode: 'campaign', point }).mods.meleeDmg).toBe(0);
    expect(runMods(p, 'christian').mods.magicDmg).toBe(0);
    expect(equipCharacterItem(p, 'christian', horde, undefined, { mode: 'campaign', point })).toBe(false);
    p.heroes.christian.attributes.hp = 2;
    new CampaignRewards(p).award('story', 'christian', 'Shared XP', 1500);
    expect(simOptionsFor(p, 'christian', { mode: 'campaign' }).heroLevel).toBe(simOptionsFor(p, 'christian').heroLevel);
    expect(simOptionsFor(p, 'christian', { mode: 'campaign' }).heroAttributes.hp).toBe(2);
  });
  it('locks future rewards until granted story points and deduplicates authored reward grants', () => {
    const p = newProfile(), later = { mission: 2, scene: 10, beat: 3 }, reward = { id: 'later-blade', name: 'Later blade', slot: 'attunement' as const, affixes: [], essential: true };
    const it = grantCampaignReward(p, 'christian', reward, later)!;
    expect(grantCampaignReward(p, 'christian', reward, later)).toBe(it);
    expect(itemValidAtStoryPoint(p, 'christian', it, point)).toBe(false);
    expect(itemValidAtStoryPoint(p, 'christian', it, later)).toBe(true); expect(uids(p)).toEqual([it.uid]);
    expect(sellCharacterItem(p, 'christian', it.uid, false, [], { mode: 'campaign', point: later })).toBe(false);
    expect(sellCharacterItem(p, 'christian', it.uid, true, [], { mode: 'campaign', point: later })).toBe(true);
    expect(grantCampaignReward(p, 'christian', reward, later)).not.toBeNull(); expect(uids(p)).toHaveLength(1);
  });
  it('replaying Mission One excludes later gear, loadout and wallet, while later checkpoint continuation restores them', () => {
    const p = newProfile(), futurePoint = { mission: 3, scene: 2, beat: 8 };
    const authored = { id: 'm3-sword-grant', zone: 'council', hero: 'christian' as const, beats: [], inventoryKit: [{ id: 'isaiah-granted', name: 'Sword of Isaiah', slot: 'attunement' as const, affixes: [], essential: true }] };
    applyCampaignSceneGear(p, authored, futurePoint); creditCharacterSilver(p, 'christian', 480, 'campaign');
    p.campaign!.checkpoints = { 3: { scene: 2, beat: 8 } };
    beginCampaignSession(p, 1, 'beginning');
    const labor = CAMPAIGN_ROUTE.findIndex(s => s.hero === 'christian' && s.zone === 'ontario'); applyCampaignSceneGear(p, CAMPAIGN_ROUTE[labor], { mission: 1, scene: labor, beat: 0 });
    expect(characterSilver(p, 'christian', 'campaign')).toBe(0);
    expect(characterItems(p, 'christian', [], { mode: 'campaign' }).some(it => it.name.includes('Isaiah'))).toBe(false);
    expect(equippedItems(p, 'christian', { mode: 'campaign' }).some(it => it.name.includes('Isaiah'))).toBe(false);
    expect(buyCampaignItem(p, 'christian', 'work-wrap')).toBe(false);
    const restored = beginCampaignSession(p, 3, 'continue'); applyCampaignSceneGear(p, authored, restored.point);
    expect(characterSilver(p, 'christian', 'campaign')).toBe(480);
    expect(equippedItems(p, 'christian', { mode: 'campaign' }).some(it => it.name.includes('Isaiah'))).toBe(true);
  });
  it('does not expose a forgone reward from an earlier attempt merely by passing its old acquisition point', () => {
    const p = newProfile(), at = { mission: 1, scene: 0, beat: 10 }, reward = { id: 'branch-one', name: 'Branch one keepsake', slot: 'hands' as const, affixes: [] };
    const item = grantCampaignReward(p, 'bard', reward, at)!;
    beginCampaignSession(p, 1, 'beginning'); applyCampaignSceneGear(p, CAMPAIGN_ROUTE[0], at);
    expect(characterItems(p, 'bard', [], { mode: 'campaign', point: at })).not.toContain(item);
    expect(grantCampaignReward(p, 'bard', reward, at)).toBe(item);
    expect(characterItems(p, 'bard', [], { mode: 'campaign', point: at })).toContain(item);
    checkpointCampaignInventory(p, 'bard', at); p.campaign!.checkpoints = { 1: { scene: at.scene, beat: at.beat } };
    const loaded = importProfile(exportProfile(p))!; beginCampaignSession(loaded, 1, 'continue'); applyCampaignSceneGear(loaded, CAMPAIGN_ROUTE[0], at);
    expect(characterItems(loaded, 'bard', [], { mode: 'campaign', point: at }).map(it => it.uid)).toContain(item.uid);
  });
  it('builds initial kits from scenes, resumes equipped choices and never takes Horde gear', () => {
    const p = newProfile(); p.stash.push(gear('Horde sword', { slot: 'attunement', owner: 'christian' })); p.equipped.christian.attunement = 'Horde sword';
    const session = beginCampaignSession(p, 1, 'beginning'); applyCampaignSceneGear(p, CAMPAIGN_ROUTE[0], session.point);
    expect(campaignInventory(p, 'bard').items.map(it => it.name)).toContain('The Bard’s lute');
    const labor = CAMPAIGN_ROUTE.findIndex(s => s.hero === 'christian' && s.zone === 'ontario');
    applyCampaignSceneGear(p, CAMPAIGN_ROUTE[labor], { mission: 1, scene: labor, beat: 0 });
    expect(equippedItems(p, 'christian', { mode: 'campaign' }).some(it => it.slot === 'attunement')).toBe(false);
    expect(campaignInventory(p, 'christian').items.some(it => /Isaiah|Horde/.test(it.name))).toBe(false);
    const story = campaignInventory(p, 'christian'), custom = storyGear('chosen', { owner: 'christian' }); grantCampaignItem(p, 'christian', custom, { mission: 1, scene: labor, beat: 0 });
    equipCharacterItem(p, 'christian', custom, undefined, { mode: 'campaign' }); checkpointCampaignInventory(p, 'christian', { mission: 1, scene: labor, beat: 2 });
    p.campaign!.checkpoints = { 1: { scene: labor, beat: 2 } };
    const loaded = importProfile(exportProfile(p))!, resumed = beginCampaignSession(loaded, 1);
    applyCampaignSceneGear(loaded, CAMPAIGN_ROUTE[labor], resumed.point);
    expect(campaignInventory(loaded, 'christian').equipped.hands).toBe('chosen'); expect(loaded.stash[0].uid).toBe('Horde sword');
    expect(story.items.length).toBe(campaignInventory(loaded, 'christian').items.length);
  });
  it('grants Natalie’s portable Lothen at its carry beat and Christian’s plain gate blade only in the marches', () => {
    const p = newProfile(), basement = CAMPAIGN_ROUTE.findIndex(s => s.zone === 'basement'), scene = CAMPAIGN_ROUTE[basement], carryBeat = scene.beats.findIndex(b => b.action === 'lothen-carry');
    applyCampaignSceneGear(p, scene, { mission: 1, scene: basement, beat: carryBeat });
    expect(campaignInventory(p, 'natalie').items.some(it => it.campaign?.reward === 'portable-lothen')).toBe(false);
    applyCampaignSceneGear(p, scene, { mission: 1, scene: basement, beat: carryBeat + 1 });
    expect(campaignInventory(p, 'natalie').items.some(it => it.campaign?.reward === 'portable-lothen')).toBe(true);
    const march = MISSION_TWO_ROUTE.findIndex(s => s.zone === 'm2-marches'); applyCampaignSceneGear(p, MISSION_TWO_ROUTE[march], { mission: 2, scene: march, beat: 0 });
    expect(equippedItems(p, 'christian', { mode: 'campaign' }).find(it => it.slot === 'attunement')?.name).toBe('Plain blade from the gate stores');
    expect(campaignInventory(p, 'christian').items.some(it => it.name.includes('Isaiah'))).toBe(false);
  });
  it('campaign finish pays story purses and does not supply transferable crafting currencies', () => {
    const p = newProfile(), rewards = new CampaignRewards(p); rewards.award('scene', 'natalie', 'Story', 100);
    const result = rewards.finish('natalie', true, [storyGear('story-loot', { owner: 'natalie' })], 2);
    expect(campaignInventory(p, 'natalie').silver).toBe(72); expect(p.heroes.natalie.silver).toBe(0); expect(p.silver).toBe(250); expect(p.dust).toBe(0);
    expect(p.stash).toEqual([]); expect(result.items).toHaveLength(1);
    const before = JSON.stringify(p); rewards.finish('natalie', true, [], 2); expect(JSON.stringify(p)).toBe(before);
  });
});

describe('co-op profile ownership and finite carry', () => {
  it('can use the same match id for two heroes on one profile without a banking receipt collision', () => {
    const p = newProfile(); beginHordeRun(p, 'christian', { runId: 'shared-match' }); beginHordeRun(p, 'natalie', { runId: 'shared-match' });
    acceptHordePickup(p, 'christian', gear('one')); acceptHordePickup(p, 'natalie', gear('two'));
    expect(endHordeRun(p, 'christian', 'shared-match').map(it => it.uid)).toEqual(['one']);
    expect(endHordeRun(p, 'natalie', 'shared-match').map(it => it.uid)).toEqual(['two']);
    expect(endHordeRun(p, 'christian', 'shared-match')).toEqual([]); expect(endHordeRun(p, 'natalie', 'shared-match')).toEqual([]);
    expect(uids(p)).toEqual(['one', 'two']); expect(p.stash.find(it => it.uid === 'two')!.owner).toBe('natalie');
    expect(importProfile(exportProfile(p))!.inventory.horde).toEqual({});
  });
  it('retains a departed P2’s profile for Silver and loot and banks it only to that profile', () => {
    const p1 = newProfile(1), p2 = newProfile(2), replacement = newProfile(3), save = vi.fn();
    const recipients = new RewardRecipients({ profile: p1, save }); recipients.register(p2); recipients.register(replacement);
    beginHordeRun(p1, 'natalie', { runId: 'p1' }); beginHordeRun(p2, 'natalie', { runId: 'p2' }); beginHordeRun(replacement, 'natalie', { runId: 'next' });
    expect(recipients.register(structuredClone(p2))).toBe(p2);
    recipients.onSilverDrop('natalie', 11, 0, p2.profileId); recipients.onLootDrop(gear('p2-loot', { owner: 'natalie' }), 0, p2.profileId);
    expect(p2.heroes.natalie.silver).toBe(11); expect(hordeCarryItems(p2, 'natalie').map(it => it.uid)).toEqual(['p2-loot']);
    expect(uids(p1)).toEqual([]); expect(uids(replacement)).toEqual([]);
    endHordeRun(p2, 'natalie', 'p2'); expect(p2.stash[0].owner).toBe('natalie'); expect(p1.stash).toEqual([]);
  });
  it('retains rejected P2 drops for world placement and never redirects them into P1', () => {
    const p1 = newProfile(1), p2 = newProfile(2), onRejectedLoot = vi.fn(), recipients = new RewardRecipients({ profile: p1, save: vi.fn(), onRejectedLoot }); recipients.register(p2);
    beginHordeRun(p2, 'natalie', { runId: 'full' });
    for (let i = 0; i < carryCapacity(p2); i++) acceptHordePickup(p2, 'natalie', gear(`p2-${i}`, { owner: 'natalie' }));
    const dropped = gear('rejected', { owner: 'natalie' });
    expect(recipients.onLootDrop(dropped, 0, p2.profileId)).toBe(true);
    expect(recipients.rejectedLoot[0]).toEqual({ item: dropped, profile: p2 }); expect(onRejectedLoot).toHaveBeenCalledWith(dropped, p2);
    expect(uids(p1)).toEqual([]); expect(uids(p2)).toHaveLength(carryCapacity(p2));
  });
  it('campaign co-op drops pay P2’s story economy and shared progression only', () => {
    const p1 = newProfile(1), p2 = newProfile(2), recipients = new RewardRecipients({ profile: p1, save: vi.fn(), campaign: { missionId: 2, killIndex: () => 1, point: () => ({ mission: 2, scene: 10, beat: 2 }) } }); recipients.register(p2);
    recipients.onSilverDrop('natalie', 7, 0, p2.profileId); recipients.onLootDrop(gear('p2-story', { owner: 'natalie' }), 0, p2.profileId);
    expect(p2.heroes.natalie.xp).toBe(4); expect(p2.heroes.natalie.silver).toBe(0); expect(campaignInventory(p2, 'natalie').silver).toBe(7);
    expect(campaignInventory(p2, 'natalie').items[0].campaign?.mission).toBe(2); expect(p2.stash).toEqual([]); expect(p1.xp).toBe(0);
  });
});
