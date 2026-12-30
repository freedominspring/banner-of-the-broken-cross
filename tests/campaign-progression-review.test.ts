import { describe, expect, it, vi } from 'vitest';
import { CampaignSim } from '../src/game/campaign-sim';
import { CAMPAIGN_ROUTE } from '../src/game/campaign-story';
import { MISSION_TWO_ROUTE } from '../src/game/mission-two-story';
import { MISSION_THREE_ROUTE } from '../src/game/mission-three-story';
import type { HeroId } from '../src/game/data/heroes';
import { CampaignRewards } from '../src/game/meta/campaign-rewards';
import { RewardRecipients } from '../src/game/meta/reward-recipients';
import { buyCampaignItem, campaignGoods, equipCharacterItem } from '../src/game/meta/character-inventory';
import { applyCampaignSceneGear, beginCampaignGuestSession, beginCampaignSession, campaignInventory, creditCharacterSilver, endCampaignSession } from '../src/game/meta/mode-inventory';
import { exportProfile, importProfile, newProfile, type Profile } from '../src/game/meta/save';

const huntScene = MISSION_TWO_ROUTE.findIndex(scene => scene.beats.some(beat => beat.hunt));
const huntBeat = MISSION_TWO_ROUTE[huntScene].beats.findIndex(beat => beat.hunt);
const researchScene = MISSION_THREE_ROUTE.findIndex(scene => scene.zone === 'm3-research-quarter');
const researchBeat = MISSION_THREE_ROUTE[researchScene].beats.findIndex(beat => beat.visit);
const savedCopy = (profile: Profile) => importProfile(exportProfile(profile))!;
function setupHunt(profile = newProfile()) {
  profile.campaign!.checkpoints ??= {};
  profile.campaign!.checkpoints[2] ??= { scene: huntScene, beat: huntBeat };
  return new CampaignSim({ hero: 'christian', campaignMission: 2, campaignProfile: profile, campaignStart: 'continue', seed: 138, godMode: true });
}

function orchardTeammates(sim: CampaignSim) {
  sim.playerTf.x = 0; sim.playerTf.z = 110;
  sim.hunt.step(1 / 60);
  sim.choreography.reset();
  sim.hunt.step(1 / 60);
  return sim.aliveEnemies();
}

describe('Campaign reward timing and loadout', () => {
  it('previews and equips an authored tavern favor as soon as the player earns it', () => {
    const profile = newProfile();
    const sim = new CampaignSim({ hero: 'bard', campaignProfile: profile, campaignStart: 'beginning' });
    sim.storyBeatIndex = sim.storyScene.beats.findIndex(beat => beat.id === 'tavern-choice');
    expect(sim.pendingChoice?.options[0].description).toContain('+12% health');
    expect(sim.chooseStoryOption(0)).toBe(true);
    const visit = sim.storyBeat.visit!;
    sim.playerTf.x = visit.x; sim.playerTf.z = visit.z;
    sim.advanceStory();
    const inventory = campaignInventory(profile, 'bard');
    const wrap = inventory.items.find(item => item.campaign?.reward === 'mended-wrap');
    expect(wrap?.uid).toBe(inventory.equipped.body);
    expect(wrap?.affixes).toContainEqual({ id: 'hpMul', v: .12 });
    expect(sim.opts.persistentBonus.hpMul).toBeCloseTo(1.12);
  });

  it('advances checkpoint Silver from the same eventual budget and leaves replay advances at zero', () => {
    const profile = newProfile(), rewards = new CampaignRewards(profile);
    expect(rewards.award('first', 'bard', 'First objective', 100)?.silver).toBe(8);
    expect(rewards.award('second', 'bard', 'Second objective', 33)?.silver).toBe(2);
    expect(campaignInventory(profile, 'bard').silver).toBe(10);
    expect(rewards.finish('bard', false, [], 0)).toMatchObject({ silver: 15, silverAdvanced: 10 });
    expect(campaignInventory(profile, 'bard').silver).toBe(15);
    expect(new CampaignRewards(profile).award('first', 'bard', 'First objective', 100)).toMatchObject({ replay: true, xp: 25, silver: 0 });
  });

  it('scales Campaign progression for both local players and banks only the increase on a harder mission clear', () => {
    const host = newProfile(), guest = newProfile();
    const initialGold = host.silver;
    const pilgrim = new CampaignRewards(host, false, 'pilgrim', 1);
    expect(pilgrim.award('first', 'bard', 'Objective', 100)).toMatchObject({ xp: 100, silver: 8 });
    expect(pilgrim.finish('bard', true, [], 0)).toMatchObject({ gold: 100 });
    const saved = savedCopy(host), recipients = new RewardRecipients({ profile: saved });
    const vigil = new CampaignRewards(saved, false, 'vigil', 1);
    recipients.retainCampaignRewards(saved, vigil);
    expect(vigil.award('first', 'bard', 'Objective', 100)).toMatchObject({ xp: 38, replay: true, silver: 0 });
    expect(recipients.campaignRewards(guest).award('guest:first', 'christian', 'Objective', 100)).toMatchObject({ xp: 150, silver: 12 });
    expect(vigil.finish('bard', true, [], 0)).toMatchObject({ gold: 50 });
    expect(new CampaignRewards(saved, false, 'warden', 1).finish('bard', true, [], 0).gold).toBe(0);
    expect(new CampaignRewards(saved, true, 'vigil', 2).finish('bard', true, [], 0).gold).toBe(0);
    expect(saved.silver - initialGold).toBe(150);
  });

  it('keeps purchased boots equipped at the next scene and stocks later sidegrades only in their chapter', () => {
    const profile = newProfile(), point = { mission: 1, scene: 0, beat: 2 };
    beginCampaignSession(profile, 1, 'beginning');
    applyCampaignSceneGear(profile, CAMPAIGN_ROUTE[0], point);
    creditCharacterSilver(profile, 'bard', 100, 'campaign');
    expect(buyCampaignItem(profile, 'bard', 'travel-boots', point)).toBe(true);
    const boots = campaignInventory(profile, 'bard').items.find(item => item.campaign?.reward === 'shop:travel-boots')!;
    expect(equipCharacterItem(profile, 'bard', boots, 'feet', { mode: 'campaign', point })).toBe(true);
    applyCampaignSceneGear(profile, CAMPAIGN_ROUTE[1], { mission: 1, scene: 1, beat: 0 });
    expect(campaignInventory(profile, 'bard').equipped.feet).toBe(boots.uid);
    expect(campaignGoods(1).some(good => good.id === 'ward-lantern')).toBe(false);
    expect(campaignGoods(2).some(good => good.id === 'ward-lantern')).toBe(true);
  });

  it('keeps live guest story gear and money out of the guest’s saved solo progress', () => {
    const guest = newProfile(), before = JSON.stringify(guest.inventory);
    const point = { mission: 2, scene: huntScene, beat: huntBeat };
    beginCampaignGuestSession(guest, 2, point);
    applyCampaignSceneGear(guest, { ...MISSION_TWO_ROUTE[huntScene], hero: 'wayward' }, point);
    expect(campaignInventory(guest, 'wayward').equipped.attunement).toBeTruthy();
    expect(new CampaignRewards(guest).award('guest:hunt-intro', 'wayward', 'Helped in the Hunt', 60)?.xp).toBe(60);
    const saved = savedCopy(guest);
    expect(saved.heroes.wayward.xp).toBe(60);
    expect(JSON.stringify(guest.inventory)).toBe(before);
    expect(campaignInventory(saved, 'wayward').canonicalPoint).toBeUndefined();
    endCampaignSession(guest);
    expect(beginCampaignSession(guest, 1, 'beginning').replay).toBe(false);
  });
});

describe('Campaign authored encounters', () => {
  it('does not pay XP or Silver again after Continue respawns the same unfinished enemy', () => {
    const first = setupHunt(), profile = first.rewards.profile;
    const firstWave = orchardTeammates(first);
    expect(firstWave.length).toBeGreaterThan(0);
    const deposited = vi.fn((hero: HeroId, amount: number) => creditCharacterSilver(profile, hero, amount, 'campaign'));
    first.onSilverDrop = deposited;
    first.killEnemy(firstWave[0], 'melee', 'light');
    expect(deposited).toHaveBeenCalledTimes(1);
    expect(profile.heroes.christian.xp).toBe(4);
    expect(first.hunt.cleared.has('orchard')).toBe(false);

    const copy = savedCopy(profile), resumed = setupHunt(copy);
    const respawned = orchardTeammates(resumed);
    expect(respawned.length).toBe(firstWave.length);
    const nextPayout = vi.fn();
    resumed.onSilverDrop = nextPayout;
    resumed.killEnemy(respawned[0], 'melee', 'light');
    expect(nextPayout).not.toHaveBeenCalled();
    expect(copy.heroes.christian.xp).toBe(4);
    resumed.killEnemy(respawned[1], 'melee', 'light');
    expect(nextPayout).toHaveBeenCalledTimes(1);
    expect(copy.heroes.christian.xp).toBe(8);
  });

  it('updates the Abbey navigation geometry only when its ward opens', () => {
    const sim = setupHunt(), fill = vi.spyOn(sim.arena.grid, 'fill');
    sim.hunt.actions.add('quarry-winch');
    sim.hunt.actions.add('beacon');
    sim.hunt.step(1 / 60);
    expect(fill).toHaveBeenCalledTimes(1);
    sim.flowTimer = 2;
    for (let tick = 0; tick < 10; tick++) sim.hunt.step(1 / 60);
    expect(fill).toHaveBeenCalledTimes(1);
    expect(sim.flowTimer).toBe(2);
  });

  it('holds Hunt enemy HP steady across Mastery and applies the saved authored difficulty', () => {
    const trained = newProfile();
    trained.rank = 15;
    trained.heroes.christian.level = 10;
    trained.heroes.christian.attributes.damage = 4;
    const novice = setupHunt(), veteran = setupHunt(trained);
    for (const sim of [novice, veteran]) expect(sim.world.get(orchardTeammates(sim)[0], 'actor')?.maxHp).toBe(37);

    const harder = newProfile();
    harder.campaign!.checkpoints = { 2: { scene: huntScene, beat: huntBeat, difficulty: 'vigil' } };
    const vigil = setupHunt(savedCopy(harder));
    expect(vigil.opts.difficulty).toBe('vigil');
    expect(vigil.world.get(orchardTeammates(vigil)[0], 'actor')?.maxHp).toBeGreaterThan(37);
  });

  it('restores an unresolved inspection search and retires it once the threat is dealt with', () => {
    const profile = newProfile(), alarm = `mission-3:${MISSION_THREE_ROUTE[researchScene].id}:inspection-alarm`;
    profile.campaign!.checkpoints = { 3: { scene: researchScene, beat: researchBeat, discoveries: [alarm] } };
    const continueMission = (p: Profile) => new CampaignSim({ hero: 'natalie', campaignMission: 3, campaignProfile: p, campaignStart: 'continue', seed: 139 });
    const first = continueMission(savedCopy(profile));
    expect(first.aliveEnemies()).toHaveLength(2);
    first.killEnemy(first.aliveEnemies()[0], 'melee', 'light');
    const resumed = continueMission(savedCopy(first.rewards.profile));
    expect(resumed.aliveEnemies()).toHaveLength(1);
    resumed.killEnemy(resumed.aliveEnemies()[0], 'melee', 'light');
    resumed.missionThree.step(1 / 60);
    expect(resumed.discoveries.has(`${alarm}:resolved`)).toBe(true);
    expect(continueMission(savedCopy(resumed.rewards.profile)).aliveEnemies()).toHaveLength(0);
  });
});
