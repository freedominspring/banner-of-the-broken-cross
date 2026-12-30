import { describe, expect, it, vi } from 'vitest';
import { Sim } from '../src/game/sim';
import { HordeTowerSim } from '../src/game/horde-tower';
import { CampaignSim } from '../src/game/campaign-sim';
import { joinCoopCompanion, removeCompanion } from '../src/game/companions';
import { GameplayInventory } from '../src/game/meta/gameplay-inventory';
import { buyCarryCapacity, carryCapacity } from '../src/game/meta/carry-capacity';
import { migrate, newProfile, saveProfile, loadProfile, createSaveSlot, createProfileInSlot, loadSaveSlots, importProfile, exportProfile } from '../src/game/meta/save';
import { buyItem, vendorStock } from '../src/game/meta/market';
import { floorSpecialty } from '../src/game/horde-floor-content';
import { campaignInventory, characterItems, creditCharacterSilver, buyCampaignItem, buyHordeItem, equipCharacterItem, hordeCarryItems, depositHordeItem, hordeRunReceipt, beginHordeRun } from '../src/game/meta/character-inventory';
import type { Item } from '../src/game/meta/loot';
import type { Profile } from '../src/game/meta/save';

const gear = (uid: string, extra: Partial<Item> = {}): Item => ({ uid, name: uid, owner: 'christian', slot: 'hands', rarity: 'common', ilvl: 5, level: 0, rerolls: 0, affixes: [], ...extra });
const memory = () => { const values = new Map<string, string>(); return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } }; };
function horde(p = newProfile(), save = (_p: Profile) => {}, training = false) {
  const inventory = new GameplayInventory({ profile: p, hero: 'christian', training, save });
  const sim = training ? new Sim({ hero: 'christian', seed: 71, ...inventory.options() }) : new HordeTowerSim({ hero: 'christian', seed: 71, startValor: 100000, ...inventory.options(), floorPurchaseHooks: inventory.floorPurchaseHooks });
  inventory.bind(sim); return { inventory, sim, profile: p };
}
function campaign(p: Profile, save = (_p: Profile) => {}, mission: 1 | 2 | 3 = 1, start: 'beginning' | 'continue' = 'continue', training = false) {
  const inventory = new GameplayInventory({ profile: p, hero: 'bard', training, campaign: { mission, start }, save });
  const sim = new CampaignSim({ hero: 'bard', seed: 71, ...inventory.options(), campaignMission: mission, campaignStart: start, campaignProfile: inventory.profile,
    onCampaignCheckpoint: () => { inventory.syncCampaign(); if (!training) save(inventory.profile!); },
    onCampaignReward: () => { inventory.syncCampaign(); if (!training) save(inventory.profile!); } });
  inventory.bind(sim, sim.rewards); return { inventory, sim };
}

describe('actual client inventory wiring with real simulations and storage', () => {
  it('migrates, shops, carries equipped gear, rejects a full pickup, banks on death once, then shops and resumes a story checkpoint', () => {
    const store = memory(), old = newProfile(1) as any; delete old.inventory;
    old.stash = [gear('legacy-sleeves')]; old.equipped.christian.hands = 'legacy-sleeves'; old.silver = 100000; old.rank = 5;
    const migrated = migrate(old); saveProfile(migrated, store);
    const profile = loadProfile(store), purchased = vendorStock(profile).find(it => it.slot === 'feet')!;
    expect(buyItem(profile, purchased.uid, 'christian')).toBe(true); expect(equipCharacterItem(profile, 'christian', purchased)).toBe(true); saveProfile(profile, store);
    const { inventory, sim } = horde(profile, p => saveProfile(p, store));
    expect(sim.pack.map(it => it.uid)).toEqual(expect.arrayContaining(['legacy-sleeves', purchased.uid]));
    const capacity = sim.packMax;
    expect(capacity).toBe(1040);
    sim.pack.push(...Array.from({ length: capacity - sim.pack.length }, (_, i) => gear(`found-${i}`)));
    sim.bankLoot(gear('ground-gear'));
    expect(sim.pack).toHaveLength(sim.packMax); expect(sim.salvaged).toBe(0);
    const ground = sim.world.query('pickup').find(e => sim.world.get(e, 'pickup')!.kind === 'gear')!;
    expect(sim.world.get(ground, 'pickup')!.item!.uid).toBe('ground-gear');
    const carried = sim.pack[0]; expect(equipCharacterItem(profile, 'christian', carried, undefined, inventory.context())).toBe(true);
    sim.stats.roundsSurvived = 2; sim.finish('dead');
    const once = JSON.stringify(loadProfile(store));
    expect(hordeCarryItems(profile, 'christian')).toEqual([]); expect(profile.stash).toHaveLength(capacity);
    expect(profile.stash.map(it => it.uid)).toContain(carried.uid);
    inventory.finish(false); sim.finish('dead'); expect(JSON.stringify(loadProfile(store))).toBe(once);
    expect(hordeRunReceipt(profile, 'christian', inventory.runId)!.banked?.items).toHaveLength(capacity);
    const restored = loadProfile(store), sharedLevel = restored.heroes.christian.level;
    const story = campaign(restored, p => saveProfile(p, store), 1, 'beginning');
    expect(characterItems(restored, 'bard', [], story.inventory.context()).some(it => it.uid === purchased.uid)).toBe(false);
    creditCharacterSilver(restored, 'bard', 40, 'campaign'); expect(buyCampaignItem(restored, 'bard', 'work-wrap', story.inventory.storyPoint())).toBe(true);
    const wraps = campaignInventory(restored, 'bard').items.find(it => it.campaign?.reward === 'shop:work-wrap')!;
    expect(equipCharacterItem(restored, 'bard', wraps, undefined, story.inventory.context())).toBe(true);
    story.sim.advanceStory(); story.sim.saveCheckpoint();
    const checkpoint = restored.campaign!.checkpoints![1], purse = campaignInventory(restored, 'bard').silver;
    story.sim.finish('abandoned');
    const continuedProfile = loadProfile(store), continued = campaign(continuedProfile, p => saveProfile(p, store));
    expect(continued.sim.storySceneIndex).toBe(checkpoint.scene); expect(continued.sim.storyBeatIndex).toBe(checkpoint.beat);
    expect(campaignInventory(continuedProfile, 'bard').equipped.hands).toBe(wraps.uid); expect(campaignInventory(continuedProfile, 'bard').silver).toBeGreaterThanOrEqual(purse);
    expect(continuedProfile.heroes.christian.level).toBe(sharedLevel); expect(continuedProfile.stash).toHaveLength(capacity);
  });
  it('leaves a rejected owner pickup intact, then collects it exactly once after making space', () => {
    const { profile, inventory, sim } = horde(); sim.pack.push(...Array.from({ length: sim.packMax }, (_, i) => gear(`full-${i}`)));
    sim.bankLoot(gear('later')); const entity = sim.world.query('pickup').find(e => sim.world.get(e, 'pickup')!.kind === 'gear')!;
    sim.stepPickups(100); expect(sim.world.get(entity, 'pickup')!.item!.uid).toBe('later');
    expect(depositHordeItem(profile, 'christian', 'full-0', inventory.runId).ok).toBe(true);
    sim.stepPickups(.1); sim.world.flush(); expect(sim.world.query('pickup').some(e => sim.world.get(e, 'pickup')!.item?.uid === 'later')).toBe(false);
    expect(sim.pack.filter(it => it.uid === 'later')).toHaveLength(1); expect(sim.pack).toHaveLength(sim.packMax); expect(sim.salvaged).toBe(0);
  });
  it.each(['dead', 'extracted', 'abandoned', 'demoComplete'] as const)('retains two departed P2 profiles and their captured loot through %s and inactive-slot saves', reason => {
    const store = memory(), primary = createSaveSlot(0, store), former = createProfileInSlot(1, store), replacement = createProfileInSlot(2, store);
    const { inventory, sim } = horde(primary, p => saveProfile(p, store));
    inventory.registerPlayer(former, 'natalie'); const first = joinCoopCompanion(sim, { hero: 'natalie', level: 1 })!; first.rewardProfile = former.profileId;
    sim.onSilverDrop!('natalie', 9, first.slot, former.profileId);
    removeCompanion(sim, first.slot); sim.world.flush();
    inventory.registerPlayer(replacement, 'wayward'); const next = joinCoopCompanion(sim, { hero: 'wayward', level: 1 })!; next.rewardProfile = replacement.profileId;
    sim.receiveInventoryLoot(gear('departed-drop', { owner: 'natalie' }), { hero: 'natalie', companion: first.slot, profileId: former.profileId });
    sim.receiveInventoryLoot(gear('replacement-drop', { owner: 'wayward' }), { hero: 'wayward', companion: next.slot, profileId: replacement.profileId });
    sim.finish(reason);
    const slots = loadSaveSlots(store); expect(slots.active).toBe(0); expect(loadProfile(store).profileId).toBe(primary.profileId);
    expect(slots.profiles[1]!.stash.map(it => it.uid)).toEqual(['departed-drop']); expect(slots.profiles[2]!.stash.map(it => it.uid)).toEqual(['replacement-drop']);
    expect(primary.stash).toEqual([]); expect(slots.profiles[1]!.heroes.natalie.silver).toBeGreaterThanOrEqual(9);
    expect(slots.profiles[1]!.inventory.horde).toEqual({}); expect(slots.profiles[2]!.inventory.horde).toEqual({});
    const snapshots = JSON.stringify(slots); inventory.finish(false); expect(JSON.stringify(loadSaveSlots(store))).toBe(snapshots);
  });
  it('applies purchased expansion immediately to an active Horde carry and only to its profile', () => {
    const { profile, inventory, sim } = horde(), p2 = newProfile(2);
    inventory.registerPlayer(p2, 'natalie');
    expect(sim.packMax).toBe(1000);
    sim.pack.push(...Array.from({ length: sim.packMax }, (_, i) => gear(`host-${i}`)));
    hordeCarryItems(p2, 'natalie').push(...Array.from({ length: carryCapacity(p2) }, (_, i) => gear(`guest-${i}`, { owner: 'natalie' })));
    sim.bankLoot(gear('host-waiting'));
    const p2Owner = { hero: 'natalie' as const, companion: 0, profileId: p2.profileId };
    expect(sim.receiveInventoryLoot(gear('guest-waiting', { owner: 'natalie' }), p2Owner)).toBe('full');

    expect(buyCarryCapacity(profile)).toBe(true);
    expect(sim.packMax).toBe(1100);
    sim.stepPickups(.1); sim.world.flush();
    expect(sim.pack.at(-1)?.uid).toBe('host-waiting');
    expect(hordeCarryItems(p2, 'natalie')).toHaveLength(1000);
    expect(sim.world.query('pickup').some(e => sim.world.get(e, 'pickup')!.item?.uid === 'guest-waiting')).toBe(true);
  });
  it.each([false, true])('retains a Campaign gear pickup at capacity and retries after an upgrade (client bound: %s)', bound => {
    const profile = newProfile(), hero = 'bard';
    const sim = bound ? campaign(profile, () => {}, 1, 'beginning').sim : new CampaignSim({
      hero, seed: 71, campaignMission: 1, campaignStart: 'beginning', campaignProfile: profile,
    });
    const carry = campaignInventory(profile, hero).items;
    carry.push(...Array.from({ length: carryCapacity(profile) - carry.length }, (_, i) => gear(`story-${i}`, { owner: hero, campaign: { mission: 1, reward: `drop:story-${i}`, essential: false } })));
    sim.bankLoot(gear('wait-in-campaign', { owner: hero }));
    expect(carry).toHaveLength(1000);
    const dropped = () => sim.world.query('pickup').filter(e => sim.world.get(e, 'pickup')!.item?.uid === 'wait-in-campaign');
    expect(dropped()).toHaveLength(1);
    sim.stepPickups(.1); sim.world.flush();
    expect(dropped()).toHaveLength(1);

    expect(buyCarryCapacity(profile)).toBe(true);
    sim.stepPickups(.1); sim.world.flush();
    expect(dropped()).toHaveLength(0);
    expect(carry.filter(item => item.uid === 'wait-in-campaign')).toHaveLength(1);
  });
  it('prevents a replacement P2 profile from collecting a full departed P2’s world drop', () => {
    const { inventory, sim } = horde(), former = newProfile(2), replacement = newProfile(3);
    inventory.registerPlayer(former, 'natalie'); const first = joinCoopCompanion(sim, { hero: 'natalie', level: 1 })!; first.rewardProfile = former.profileId;
    hordeCarryItems(former, 'natalie').push(...Array.from({ length: carryCapacity(former) }, (_, i) => gear(`old-${i}`, { owner: 'natalie' })));
    sim.receiveInventoryLoot(gear('old-ground', { owner: 'natalie' }), { hero: 'natalie', companion: first.slot, profileId: former.profileId });
    removeCompanion(sim, first.slot); sim.world.flush(); inventory.registerPlayer(replacement, 'natalie'); const next = joinCoopCompanion(sim, { hero: 'natalie', level: 1 })!; next.rewardProfile = replacement.profileId;
    const pickup = sim.world.query('pickup').find(e => sim.world.get(e, 'pickup')!.item?.uid === 'old-ground')!, dropTf = sim.world.get(pickup, 'tf')!;
    Object.assign(sim.world.get(next.e, 'tf')!, { x: dropTf.x, z: dropTf.z }); sim.stepPickups(1);
    expect(hordeCarryItems(replacement, 'natalie')).toEqual([]); expect(sim.world.get(pickup, 'pickup')!.owner!.profileId).toBe(former.profileId);
  });
  it('binds production floor hooks to one owner and never charges full carry or inserts stock twice', () => {
    const { profile, sim } = horde(); const tower = sim as HordeTowerSim;
    tower.floorState.clears = 1; tower.phase = 'intermission'; tower.openDoor(tower.arena.doors.findIndex(d => d.id === 'gallery-gate'));
    sim.pack.push(...Array.from({ length: sim.packMax }, (_, i) => gear(`carry-${i}`))); const before = tower.valor;
    expect(tower.purchaseFloorOffer('offer:0:gallery')).toBe(false); expect(tower.valor).toBe(before);
    depositHordeItem(profile, 'christian', 'carry-0'); expect(tower.purchaseFloorOffer('offer:0:gallery')).toBe(true);
    expect(tower.valor).toBe(before - floorSpecialty(0).cost); expect(sim.pack.filter(it => it.name === floorSpecialty(0).stock)).toHaveLength(1);
    expect(tower.purchaseFloorOffer('offer:0:gallery')).toBe(false); expect(tower.valor).toBe(before - floorSpecialty(0).cost);
  });
  it('quartermaster purchases charge only the captured P2 purse and reject full carry without spending', () => {
    const { profile, inventory, sim } = horde(), p2 = newProfile(2);
    inventory.registerPlayer(p2, 'natalie'); p2.heroes.natalie.silver = 100; profile.heroes.christian.silver = 300;
    campaignInventory(p2, 'natalie').silver = 900;
    expect(buyHordeItem(p2, 'natalie', 'work-wrap', inventory.context(p2, 'natalie'))).toBe(true);
    const item = hordeCarryItems(p2, 'natalie')[0];
    expect(equipCharacterItem(p2, 'natalie', item, undefined, inventory.context(p2, 'natalie'))).toBe(true);
    expect(p2.heroes.natalie.silver).toBe(80); expect(profile.heroes.christian.silver).toBe(300); expect(campaignInventory(p2, 'natalie').silver).toBe(900);
    hordeCarryItems(p2, 'natalie').push(...Array.from({ length: carryCapacity(p2) - 1 }, (_, i) => gear(`p2-shop-${i}`, { owner: 'natalie' })));
    expect(buyHordeItem(p2, 'natalie', 'travel-boots', inventory.context(p2, 'natalie'))).toBe(false);
    expect(p2.heroes.natalie.silver).toBe(80); expect(hordeCarryItems(p2, 'natalie')).toHaveLength(carryCapacity(p2));
    sim.finish('dead'); expect(p2.stash.some(it => it.uid === item.uid)).toBe(true); expect(p2.equipped.natalie.hands).toBe(item.uid);
    expect(profile.stash.some(it => it.uid === item.uid)).toBe(false);
  });
  it('AI companions retain prepared equipment bonuses and bank their carried equipment once', () => {
    const p = newProfile(); p.rank = 5; p.companions = ['natalie'];
    const sleeves = gear('ai-prepared', { owner: 'natalie', affixes: [{ id: 'hpMul', v: .2 }] });
    p.stash.push(sleeves); p.equipped.natalie.hands = sleeves.uid;
    beginHordeRun(p, 'natalie', { withdraw: [sleeves.uid] }); expect(p.stash).toEqual([]);
    const { inventory, sim } = horde(p);
    expect(inventory.options()!.companions[0].hpMul).toBeCloseTo(1.2);
    expect(sim.companions[0].hero).toBe('natalie'); expect(hordeCarryItems(p, 'natalie')).toEqual([sleeves]);
    sim.finish('dead'); expect(p.stash.filter(it => it.uid === sleeves.uid)).toHaveLength(1);
    inventory.finish(false); expect(p.stash.filter(it => it.uid === sleeves.uid)).toHaveLength(1); expect(p.inventory.horde).toEqual({});
  });
  it('applies authored Mission Three kits but excludes future gear/purses on Mission One replay', () => {
    const p = newProfile(); p.campaign!.completed = [1, 2]; const third = campaign(p, () => {}, 3, 'beginning');
    expect(campaignInventory(p, 'natalie').items.some(it => it.campaign?.reward === 'portable-lothen')).toBe(true);
    creditCharacterSilver(p, 'natalie', 200, 'campaign'); third.sim.saveCheckpoint(); third.sim.finish('abandoned');
    const first = campaign(p, () => {}, 1, 'beginning');
    expect(characterItems(p, 'natalie', [], first.inventory.context(p, 'natalie')).some(it => it.campaign?.mission === 3)).toBe(false);
    expect(campaignInventory(p, 'natalie').silver).toBe(0);
    expect(first.inventory.visualProfile(p)!.stash.some(it => it.campaign?.mission === 3)).toBe(false);
  });
  it('training cannot bank or autosave real items, currencies, XP or either co-op profile', () => {
    const p = newProfile(), p2 = newProfile(2); p.stash.push(gear('real')); p.equipped.christian.hands = 'real';
    const before = JSON.stringify([p, p2]), save = vi.fn(), { inventory, sim } = horde(p, save, true);
    inventory.registerPlayer(p2, 'natalie'); sim.bankLoot(gear('fake')); sim.onSilverDrop!('natalie', 10, 0, p2.profileId); sim.finish('dead'); inventory.finish(false);
    expect(JSON.stringify([p, p2])).toBe(before); expect(save).not.toHaveBeenCalled();
    const practice = campaign(p, save, 1, 'beginning', true); practice.sim.advanceStory(); practice.sim.reward('training-xp', 'Practice', 1000); practice.sim.finish('abandoned');
    expect(JSON.stringify([p, p2])).toBe(before); expect(save).not.toHaveBeenCalled();
  });
  it('recovery banks an interrupted started match while preserving intentional prepared carry', () => {
    const p = newProfile(), running = horde(p); running.sim.bankLoot(gear('interrupted'));
    const loaded = importProfile(exportProfile(p))!, next = horde(loaded);
    expect(loaded.stash.map(it => it.uid)).toContain('interrupted'); expect(next.sim.pack).toEqual([]); expect(next.inventory.runId).not.toBe(running.inventory.runId);
  });
  it('direct Campaign load also recovers an interrupted Horde match without bringing its gear into the story', () => {
    const p = newProfile(), running = horde(p); running.sim.bankLoot(gear('interrupted-to-story'));
    const loaded = importProfile(exportProfile(p))!, next = campaign(loaded, () => {}, 1, 'beginning');
    expect(loaded.stash.map(it => it.uid)).toEqual(['interrupted-to-story']); expect(loaded.inventory.horde).toEqual({});
    expect(next.inventory.visualProfile(loaded)!.stash.some(it => it.uid === 'interrupted-to-story')).toBe(false);
  });
});
