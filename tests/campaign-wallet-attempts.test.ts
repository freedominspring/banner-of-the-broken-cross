import { describe, expect, it } from 'vitest';
import { CampaignSim } from '../src/game/campaign-sim';
import { GameplayInventory } from '../src/game/meta/gameplay-inventory';
import { newProfile, importProfile, exportProfile, type Profile } from '../src/game/meta/save';
import { beginCampaignSession, endCampaignSession, campaignInventory, canonicalCampaignSilver,
  creditCharacterSilver, checkpointCampaignInventory, characterItems, buyCampaignItem,
  sellCharacterItem, grantCampaignItem, grantCampaignReward, equipCharacterItem, characterSaleValue } from '../src/game/meta/character-inventory';

const first = { mission: 1, scene: 0, beat: 2 }, second = { mission: 2, scene: 0, beat: 2 };
const keepsake = { id: 'wallet-essential', name: 'Essential keepsake', slot: 'relic' as const, affixes: [], essential: true };
function forwardProfile() {
  const p = newProfile(); p.silver = 817; p.heroes.bard.silver = 500; p.heroes.natalie.silver = 600;
  beginCampaignSession(p, 1, 'beginning');
  creditCharacterSilver(p, 'bard', 40, 'campaign'); creditCharacterSilver(p, 'natalie', 30, 'campaign');
  const item = grantCampaignReward(p, 'bard', keepsake, first)!;
  equipCharacterItem(p, 'bard', item, undefined, { mode: 'campaign', point: first });
  checkpointCampaignInventory(p, 'bard', first); endCampaignSession(p); p.campaign!.completed = [1];
  beginCampaignSession(p, 2, 'beginning');
  creditCharacterSilver(p, 'bard', 60, 'campaign'); creditCharacterSilver(p, 'natalie', 20, 'campaign');
  checkpointCampaignInventory(p, 'bard', second); checkpointCampaignInventory(p, 'natalie', second);
  p.campaign!.checkpoints = { 2: { scene: second.scene, beat: second.beat } }; endCampaignSession(p);
  return { p, item };
}
const balances = (p: Profile) => ({ bard: canonicalCampaignSilver(p, 'bard'), natalie: canonicalCampaignSilver(p, 'natalie'),
  hordeBard: p.heroes.bard.silver, hordeNatalie: p.heroes.natalie.silver, gold: p.silver });

describe('per-character canonical Campaign money and attempt isolation', () => {
  it('seeds each forward mission from that character’s latest legitimate balance, never another hero or Horde', () => {
    const { p } = forwardProfile();
    expect(balances(p)).toEqual({ bard: 100, natalie: 50, hordeBard: 500, hordeNatalie: 600, gold: 817 });
    beginCampaignSession(p, 3, 'beginning');
    expect(campaignInventory(p, 'bard').silver).toBe(100); expect(campaignInventory(p, 'natalie').silver).toBe(50);
    expect(campaignInventory(p, 'christian').silver).toBe(0);
    creditCharacterSilver(p, 'bard', 9, 'campaign');
    expect(campaignInventory(p, 'natalie').silver).toBe(50); expect(canonicalCampaignSilver(p, 'bard')).toBe(109);
  });
  it('replay earnings, spending and essential sales neither add to nor erase future canonical money or equipment', () => {
    const { p, item } = forwardProfile(), before = balances(p), canonicalGear = { ...campaignInventory(p, 'bard').canonicalEquipped };
    const session = beginCampaignSession(p, 1, 'beginning'); expect(session.replay).toBe(true);
    expect(campaignInventory(p, 'bard').silver).toBe(0); expect(campaignInventory(p, 'natalie').silver).toBe(0);
    creditCharacterSilver(p, 'bard', 200, 'campaign'); creditCharacterSilver(p, 'natalie', 333, 'campaign');
    expect(buyCampaignItem(p, 'bard', 'work-wrap', first)).toBe(true);
    const purchased = campaignInventory(p, 'bard').items.find(i => i.campaign?.reward === 'shop:work-wrap')!;
    expect(grantCampaignReward(p, 'bard', keepsake, first)!.uid).toBe(item.uid);
    expect(sellCharacterItem(p, 'bard', item.uid, true, [], { mode: 'campaign', point: first })).toBe(true);
    expect(characterItems(p, 'bard', [], { mode: 'campaign', point: first })).not.toContain(item);
    expect(campaignInventory(p, 'bard').items.some(i => i.uid === item.uid)).toBe(true);
    expect(balances(p)).toEqual(before); endCampaignSession(p);
    expect(balances(p)).toEqual(before); expect(campaignInventory(p, 'bard').silver).toBe(100);
    expect(campaignInventory(p, 'bard').equipped).toEqual(canonicalGear);
    beginCampaignSession(p, 2, 'continue');
    expect(campaignInventory(p, 'bard').silver).toBe(100); expect(campaignInventory(p, 'natalie').silver).toBe(50);
    expect(characterItems(p, 'bard', [], { mode: 'campaign', point: second }).map(i => i.uid)).not.toContain(purchased.uid);
    expect(sellCharacterItem(p, 'bard', purchased.uid, true, [], { mode: 'campaign', point: second })).toBe(false);
    expect(balances(p)).toEqual(before);
  });
  it('Continue keeps the same replay attempt and both heroes’ earned/spent purses while protecting the canonical wallet', () => {
    const { p } = forwardProfile(), before = balances(p), start = beginCampaignSession(p, 1, 'beginning');
    creditCharacterSilver(p, 'bard', 93, 'campaign'); creditCharacterSilver(p, 'natalie', 31, 'campaign');
    buyCampaignItem(p, 'natalie', 'work-wrap', first);
    checkpointCampaignInventory(p, 'bard', first); checkpointCampaignInventory(p, 'natalie', first);
    p.campaign!.checkpoints![1] = { scene: first.scene, beat: first.beat };
    endCampaignSession(p); const loaded = importProfile(exportProfile(p))!;
    const continued = beginCampaignSession(loaded, 1, 'continue');
    expect(continued.id).toBe(start.id); expect(continued.replay).toBe(true);
    expect(campaignInventory(loaded, 'bard').silver).toBe(93); expect(campaignInventory(loaded, 'natalie').silver).toBe(11);
    expect(balances(loaded)).toEqual(before);
    creditCharacterSilver(loaded, 'natalie', 7, 'campaign'); endCampaignSession(loaded);
    beginCampaignSession(loaded, 2, 'continue'); expect(campaignInventory(loaded, 'natalie').silver).toBe(50); expect(balances(loaded)).toEqual(before);
  });
  it('Continue of the legitimate unfinished mission preserves its own latest earned/spent wallet', () => {
    const { p } = forwardProfile(); beginCampaignSession(p, 2, 'continue');
    creditCharacterSilver(p, 'bard', 17, 'campaign'); creditCharacterSilver(p, 'natalie', 11, 'campaign');
    expect(buyCampaignItem(p, 'bard', 'work-wrap', second)).toBe(true);
    checkpointCampaignInventory(p, 'bard', second); checkpointCampaignInventory(p, 'natalie', second); endCampaignSession(p);
    const loaded = importProfile(exportProfile(p))!; expect(beginCampaignSession(loaded, 2, 'continue').replay).toBe(false);
    expect(campaignInventory(loaded, 'bard').silver).toBe(97); expect(campaignInventory(loaded, 'natalie').silver).toBe(61);
    expect(canonicalCampaignSilver(loaded, 'bard')).toBe(97); expect(canonicalCampaignSilver(loaded, 'natalie')).toBe(61);
  });
  it('a stale forward checkpoint cannot make completed-mission Continue alter a later canonical wallet', () => {
    const { p } = forwardProfile(), before = balances(p);
    p.campaign!.checkpoints![1] = { scene: first.scene, beat: first.beat };
    expect(campaignInventory(p, 'bard').attempts[1].replay).toBe(false);
    expect(beginCampaignSession(p, 1, 'continue').replay).toBe(true);
    expect(campaignInventory(p, 'bard').silver).toBe(40);
    creditCharacterSilver(p, 'bard', 100, 'campaign'); endCampaignSession(p);
    expect(balances(p)).toEqual(before);
  });
  it('migration upgrades a stale active forward session before checkpointing, sales or end can mutate canonical state', () => {
    const { p, item } = forwardProfile(), before = balances(p), story = campaignInventory(p, 'bard'), id = story.attempts[1].id;
    p.inventory.session = { profileId: p.profileId, id, replay: false, mission: 1, start: 'continue', point: first, available: { bard: [item.uid] } };
    story.silver = 93; story.point = first; story.attempts[1].silver = 93;
    const loaded = importProfile(exportProfile(p))!;
    expect(loaded.inventory.session!.replay).toBe(true); expect(campaignInventory(loaded, 'bard').attempts[1].replay).toBe(true);
    expect(sellCharacterItem(loaded, 'bard', item.uid, true, [], { mode: 'campaign', point: first })).toBe(true);
    expect(campaignInventory(loaded, 'bard').items.some(i => i.uid === item.uid)).toBe(true);
    creditCharacterSilver(loaded, 'bard', 100, 'campaign'); endCampaignSession(loaded); expect(balances(loaded)).toEqual(before);
  });
  it('retained essential replay recovery remains available later, but its authored sale credit pays only once', () => {
    const { p, item } = forwardProfile(); beginCampaignSession(p, 2, 'continue');
    expect(sellCharacterItem(p, 'bard', item.uid, true, [], { mode: 'campaign', point: second })).toBe(true);
    endCampaignSession(p); const before = balances(p);
    beginCampaignSession(p, 1, 'beginning');
    const reacquired = grantCampaignReward(p, 'bard', keepsake, first)!;
    expect(reacquired.uid).not.toBe(item.uid); expect(characterItems(p, 'bard', [], { mode: 'campaign', point: first })).toContain(reacquired);
    for (let i = 0; i < 4; i++) {
      expect(sellCharacterItem(p, 'bard', reacquired.uid, true, [], { mode: 'campaign', point: first })).toBe(true);
      expect(grantCampaignReward(p, 'bard', keepsake, first)!.uid).toBe(reacquired.uid);
    }
    expect(balances(p)).toEqual(before); endCampaignSession(p); beginCampaignSession(p, 2, 'continue');
    expect(characterItems(p, 'bard', [], { mode: 'campaign', point: second })).toContain(reacquired);
    expect(sellCharacterItem(p, 'bard', reacquired.uid, true, [], { mode: 'campaign', point: second })).toBe(true);
    expect(balances(p)).toEqual(before);
  });
  it('an essential sold within replay is not recovered at its end and does not consume a canonical sale credit', () => {
    const { p } = forwardProfile(); beginCampaignSession(p, 1, 'beginning');
    const reward = { ...keepsake, id: 'different-essential' }, item = grantCampaignReward(p, 'bard', reward, first)!;
    expect(sellCharacterItem(p, 'bard', item.uid, true, [], { mode: 'campaign', point: first })).toBe(true);
    expect(campaignInventory(p, 'bard').saleCredits['1:different-essential']).toBeUndefined();
    endCampaignSession(p); beginCampaignSession(p, 2, 'continue');
    expect(characterItems(p, 'bard', [], { mode: 'campaign', point: second })).not.toContain(item);
  });
  it('a newly found replay essential may be retained, but cannot introduce a first canonical sale credit', () => {
    const { p } = forwardProfile(), before = balances(p); beginCampaignSession(p, 1, 'beginning');
    const item = grantCampaignReward(p, 'bard', { ...keepsake, id: 'new-replay-essential' }, first)!;
    endCampaignSession(p); beginCampaignSession(p, 2, 'continue');
    expect(characterItems(p, 'bard', [], { mode: 'campaign', point: second })).toContain(item);
    expect(sellCharacterItem(p, 'bard', item.uid, true, [], { mode: 'campaign', point: second })).toBe(true);
    expect(balances(p)).toEqual(before);
  });
  it('later forward registration cannot clear a replay-only essential’s sale-credit restriction or move its original provenance', () => {
    const { p } = forwardProfile(), before = balances(p); beginCampaignSession(p, 1, 'beginning');
    const reward = { ...keepsake, id: 'weapon:sticky-replay-only' }, item = grantCampaignReward(p, 'bard', reward, first)!;
    endCampaignSession(p); beginCampaignSession(p, 2, 'continue');
    expect(grantCampaignItem(p, 'bard', item, second)).toBe(true);
    expect(grantCampaignItem(p, 'bard', item, second, { authoredAcquisition: true })).toBe(true);
    expect(grantCampaignItem(p, 'bard', item, first, { authoredAcquisition: true })).toBe(true);
    expect(campaignInventory(p, 'bard').origins[item.uid]).toEqual(first);
    expect(characterSaleValue(p, 'bard', item, { mode: 'campaign', point: second })).toBe(0);
    expect(sellCharacterItem(p, 'bard', item.uid, true, [], { mode: 'campaign', point: second })).toBe(true);
    expect(balances(p)).toEqual(before);
  });
  it('only an actual forward authored acquisition at the original source may clear recovery-only, never an already spent credit', () => {
    const p = newProfile(); beginCampaignSession(p, 1, 'beginning');
    const item = grantCampaignReward(p, 'bard', keepsake, first)!, story = campaignInventory(p, 'bard'), key = `1:${keepsake.id}`;
    story.recoveryOnly[key] = true;
    grantCampaignItem(p, 'bard', item, first); expect(story.recoveryOnly[key]).toBe(true);
    grantCampaignReward(p, 'bard', keepsake, { ...first, beat: first.beat + 1 }); expect(story.recoveryOnly[key]).toBe(true);
    grantCampaignReward(p, 'bard', keepsake, first); expect(story.recoveryOnly[key]).toBeUndefined();
    story.saleCredits[key] = true; story.recoveryOnly[key] = true; grantCampaignReward(p, 'bard', keepsake, first);
    expect(characterSaleValue(p, 'bard', item, { mode: 'campaign', point: first })).toBe(0);
  });
  it.each(['dead', 'abandoned', 'extracted', 'demoComplete'] as const)('Beginning of an unfinished established mission isolates %s and Continue keeps the latest attempt', reason => {
    const p = newProfile(); p.heroes.bard.silver = 321; p.silver = 817;
    beginCampaignSession(p, 1, 'beginning'); creditCharacterSilver(p, 'bard', 42, 'campaign'); creditCharacterSilver(p, 'natalie', 17, 'campaign');
    checkpointCampaignInventory(p, 'bard', first); p.campaign!.checkpoints = { 1: { scene: first.scene, beat: first.beat } }; endCampaignSession(p);
    const before = balances(p), frontier = { ...campaignInventory(p, 'bard').canonicalPoint! };
    const inventory = new GameplayInventory({ profile: p, hero: 'bard', campaign: { mission: 1, start: 'beginning' }, save: () => {} });
    const sim = new CampaignSim({ hero: 'bard', ...inventory.options(), campaignMission: 1, campaignProfile: p, campaignStart: 'beginning' }); inventory.bind(sim, sim.rewards);
    expect(p.inventory.session!.replay).toBe(true); const id = p.inventory.session!.id;
    sim.onSilverDrop!('bard', 100, -1); sim.onSilverDrop!('natalie', 11, -1);
    expect(buyCampaignItem(p, 'bard', 'work-wrap', inventory.storyPoint())).toBe(true);
    sim.saveCheckpoint(); if (reason === 'demoComplete') sim.completed = true; sim.finish(reason);
    expect(balances(p)).toEqual(before); expect(campaignInventory(p, 'bard').canonicalPoint).toEqual(frontier);
    expect(p.campaign!.completed).toEqual([]);
    const loaded = importProfile(exportProfile(p))!, resumed = beginCampaignSession(loaded, 1, 'continue');
    expect(resumed.id).toBe(id); expect(resumed.replay).toBe(true);
    expect(campaignInventory(loaded, 'bard').silver).toBe(reason === 'demoComplete' ? 140 : 80); expect(campaignInventory(loaded, 'natalie').silver).toBe(11);
    endCampaignSession(loaded); expect(balances(loaded)).toEqual(before);
    beginCampaignSession(loaded, 2, 'beginning'); expect(campaignInventory(loaded, 'bard').silver).toBe(42); expect(campaignInventory(loaded, 'natalie').silver).toBe(17);
  });
  it('commits a cleared replay without duplicating Gold or removing another mission’s checkpoint', () => {
    const { p } = forwardProfile(), before = balances(p), commits: string[] = [];
    const receipt = 'completion-gold:1:pilgrim';
    p.campaign!.rewarded = [receipt];
    const inventory = new GameplayInventory({ profile: p, hero: 'bard', campaign: { mission: 1, start: 'beginning' },
      save: profile => { commits.push(exportProfile(profile)); } });
    const sim = new CampaignSim({ hero: 'bard', ...inventory.options(), difficulty: 'pilgrim',
      campaignMission: 1, campaignProfile: p, campaignStart: 'beginning' });
    inventory.bind(sim, sim.rewards);
    sim.saveCheckpoint();
    expect(p.inventory.session!.replay).toBe(true);
    expect(p.campaign!.checkpoints?.[1]).toBeDefined();
    commits.length = 0;
    sim.completed = true; sim.finish('extracted');
    expect(inventory.finish(true)).toMatchObject({ gold: 0, silver: 60 });
    expect(commits).toHaveLength(1);
    expect(p.campaign!.rewarded!.filter(key => key === receipt)).toEqual([receipt]);
    const loaded = importProfile(commits[0])!;
    expect(balances(loaded)).toEqual(before);
    expect(loaded.campaign!.rewarded!.filter(key => key === receipt)).toEqual([receipt]);
    expect(loaded.campaign!.completed).toEqual([1]);
    expect(loaded.campaign!.checkpoints?.[1]).toBeUndefined();
    expect(loaded.campaign!.checkpoints?.[2]).toMatchObject({ scene: second.scene, beat: second.beat });
    expect(loaded.inventory.session).toBeUndefined();
  });
  it.each(['dead', 'abandoned', 'extracted', 'demoComplete'] as const)('real replay end %s cannot change either canonical purse after Mission Two', reason => {
    const { p } = forwardProfile(), before = balances(p), xp = p.heroes.bard.xp;
    const inventory = new GameplayInventory({ profile: p, hero: 'bard', campaign: { mission: 1, start: 'beginning' }, save: () => {} });
    const sim = new CampaignSim({ hero: 'bard', ...inventory.options(), seed: 91, campaignMission: 1, campaignStart: 'beginning', campaignProfile: p,
      onCampaignCheckpoint: () => inventory.syncCampaign(), onCampaignReward: () => inventory.syncCampaign() });
    inventory.bind(sim, sim.rewards);
    sim.onSilverDrop!('bard', 21, -1); sim.onSilverDrop!('natalie', 34, -1);
    sim.reward('replay-own-quest', 'Replay quest', 100, false, 'bard');
    expect(buyCampaignItem(p, 'bard', 'work-wrap', inventory.storyPoint())).toBe(true);
    if (reason === 'demoComplete') sim.completed = true;
    sim.finish(reason); inventory.finish(reason === 'extracted');
    expect(balances(p)).toEqual(before); expect(campaignInventory(p, 'bard').silver).toBe(100); expect(campaignInventory(p, 'natalie').silver).toBe(50);
    expect(p.heroes.bard.xp).toBeGreaterThan(xp);
    expect(balances(importProfile(exportProfile(p))!)).toEqual(before);
  });
});
