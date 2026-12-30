import { describe, expect, it } from 'vitest';
import { CampaignSim } from '../src/game/campaign-sim';
import { CAMPAIGN_ROUTE } from '../src/game/campaign-story';
import { MISSION_TWO_ROUTE } from '../src/game/mission-two-story';
import { campaignCheckpoint, markCampaignComplete } from '../src/game/campaign';
import { newProfile, migrate, exportProfile, importProfile } from '../src/game/meta/save';
import { emptyCommand } from '../src/game/types';
import { campaignInventory } from '../src/game/meta/character-inventory';

const make = (profile = newProfile(), campaignStart: 'beginning' | 'continue' = 'continue', campaignMission: 1 | 2 = 1) => new CampaignSim({ hero: 'bard', campaignProfile: profile, campaignStart, campaignMission, godMode: true, seed: 31 });
const scene = (s: CampaignSim, index: number) => (s as any).setScene(index, false);

describe('explicit campaign attempts and durable scene checkpoints', () => {
  it('autosaves the first beat and each completed dialogue in Mission One', () => {
    const p = newProfile(), s = make(p);
    expect(campaignCheckpoint(p, 1)).toMatchObject({ scene: 0, beat: 0 });
    s.advanceStory(); expect(campaignCheckpoint(p, 1)?.beat).toBe(1);
    const continued = make(importProfile(exportProfile(p))!);
    expect(continued.storyBeat.id).toBe(s.storyBeat.id); expect(continued.player.hero).toBe('bard');
  });
  it.each([0, 5, 6])('restores either branch in scene %i without mutating source or paying again', index => {
    for (const selected of [0, 1]) {
      const p = newProfile(), s = make(p); scene(s, index);
      s.storyBeatIndex = s.storyScene.beats.findIndex(b => b.choice);
      const option = s.pendingChoice!.options[selected], other = s.pendingChoice!.options[1 - selected];
      s.chooseStoryOption(selected);
      const saved = importProfile(exportProfile(p))!, stash = JSON.stringify(saved.stash), xp = saved.xp;
      const resumed = make(saved);
      expect(resumed.storySceneIndex).toBe(index); expect(resumed.storyBeat.id).toBe(option.beats[0].id);
      expect(resumed.storyScene.beats.some(b => b.id === other.beats[0].id)).toBe(false);
      expect(CAMPAIGN_ROUTE[index].beats.some(b => b.choice)).toBe(true);
      expect(saved.xp).toBe(xp); expect(JSON.stringify(saved.stash)).toBe(stash);
      const v = resumed.storyBeat.visit!; resumed.playerTf.x = v.x; resumed.playerTf.z = v.z; resumed.advanceStory();
      expect(campaignInventory(saved, resumed.player.hero).items.some(it => it.campaign?.reward === option.beats[0].rewardItem!.id)).toBe(true);
    }
  });
  it('restores Natalie carrying the lit Lothen and permits her next concealed objective', () => {
    const p = newProfile(), s = make(p); scene(s, 6);
    s.storyBeatIndex = s.storyScene.beats.findIndex(b => b.action === 'lothen-carry');
    const pickup = s.storyBeat.visit!; s.playerTf.x = pickup.x; s.playerTf.z = pickup.z; s.advanceStory();
    expect(s.party.carrying).toBe(true);
    const restored = make(importProfile(exportProfile(p))!);
    expect(restored.player.hero).toBe('natalie'); expect(restored.party.carrying).toBe(true); expect(restored.party.lit).toBe(true);
    restored.storyBeatIndex = restored.storyScene.beats.findIndex(b => b.visit?.party && b.visit.concealed);
    const v = restored.storyBeat.visit!; restored.playerTf.x = v.x; restored.playerTf.z = v.z;
    restored.party.lothen!.x = v.x; restored.party.lothen!.z = v.z;
    for (const friend of restored.party.friends) { friend.x = v.x; friend.z = v.z; }
    const before = restored.storyBeatIndex; restored.advanceStory(); expect(restored.storyBeatIndex).toBe(before + 1);
  });
  it.each(['dead', 'extracted', 'abandoned'] as const)('keeps an unfinished checkpoint when ending with %s', reason => {
    const p = newProfile(), s = make(p); s.advanceStory(); s.playerTf.x = 1; s.playerTf.z = 4;
    s.finish(reason); expect(p.campaign!.completed).toEqual([]);
    expect(campaignCheckpoint(p, 1)).toMatchObject({ scene: 0, beat: 1, position: [1, 4] });
    const resumed = make(p); expect(resumed.playerTf.x).toBe(1); expect(resumed.playerTf.z).toBe(4);
  });
  it('preserves a manually extinguished Lothen and its remaining charge', () => {
    const p = newProfile(), s = make(p); scene(s, 6); s.party.action('lothen-carry'); s.party.lothen!.lit = false; s.party.charge = 38;
    s.storyBeatIndex = s.storyScene.beats.findIndex(b => b.action === 'lothen-carry') + 1; s.saveCheckpoint();
    const resumed = make(importProfile(exportProfile(p))!); expect(resumed.party.carrying).toBe(true); expect(resumed.party.lit).toBe(false); expect(resumed.party.charge).toBe(38);
  });
  it('starting from the beginning resets only the selected attempt, not other checkpoints or progression', () => {
    const p = newProfile(); p.heroes.christian.level = 6; p.heroes.christian.silver = 98; p.silver = 450;
    p.campaign = { completed: [1], rewarded: ['christian:prior'], checkpoints: { 1: { scene: 6, beat: 8 }, 2: { scene: 4, beat: 3 } } };
    const before = JSON.stringify({ heroes: p.heroes, silver: p.silver, stash: p.stash });
    const s = make(p, 'beginning'); expect(s.storySceneIndex).toBe(0); expect(s.storyBeatIndex).toBe(0); expect(s.player.hero).toBe('bard');
    expect(p.campaign.checkpoints![2]).toEqual({ scene: 4, beat: 3 }); expect(p.campaign.completed).toEqual([1]); expect(p.campaign.rewarded).toEqual(['christian:prior']);
    expect(JSON.stringify({ heroes: p.heroes, silver: p.silver, stash: p.stash })).toBe(before);
  });
  it('restores the witch hunt from its safe checkpoint with cleared encounters, gates and branch intact', () => {
    const p = newProfile(); p.campaign!.completed = [1];
    p.campaign!.checkpoints = { 2: { scene: 10, beat: MISSION_TWO_ROUTE[10].beats.findIndex(b => b.hunt), hunt: { cleared: ['orchard', 'quarry'], actions: ['quarry-winch', 'bell-rope'], choice: 'scout', checkpoint: [130, 337], defeated: false }, position: [30, 610] } };
    const s = make(p, 'continue', 2); expect(s.hunt.active).toBe(true); expect(s.hunt.choice).toBe('scout');
    expect([...s.hunt.cleared]).toEqual(['orchard', 'quarry']); expect(s.hunt.wardBroken && s.hunt.signalsStopped).toBe(true);
    expect(s.playerTf.x).toBe(130); expect(s.playerTf.z).toBe(337); expect(s.arena.grid.navCost[s.arena.grid.cellAt(30, 550)]).toBe(1);
    const fresh = make(p, 'beginning', 2); expect(fresh.storySceneIndex).toBe(0); expect(fresh.player.hero).toBe('christian'); expect(fresh.hunt.cleared.size).toBe(0);
  });
  it('removes a finished attempt while keeping replay seals; completion cannot recreate a checkpoint', () => {
    const p = newProfile(), s = make(p); s.completed = true; markCampaignComplete(p, 1); s.finish('extracted'); s.saveCheckpoint();
    expect(p.campaign!.completed).toEqual([1]); expect(campaignCheckpoint(p, 1)).toBeUndefined();
    make(p, 'beginning'); expect(campaignCheckpoint(p, 1)).toBeDefined(); expect(p.campaign!.completed).toEqual([1]);
  });
  it('migrates old checkpoints, bounds new fields and rejects invalid positions without invalidating the mission', () => {
    const p = migrate({ campaign: { completed: [1], checkpoints: { 1: { scene: 6, beat: 12, choices: { good: 'one', bad: 55 }, discoveries: ['found', 'found', 123], position: [Infinity, 3] }, 2: { scene: 4, beat: 5 } } } });
    expect(campaignCheckpoint(p, 1)).toEqual({ scene: 6, beat: 12, choices: { good: 'one' }, discoveries: ['found'] });
    expect(campaignCheckpoint(p, 2)).toEqual({ scene: 4, beat: 5 });
    for (const c of [{ scene: -1, beat: 0 }, { scene: 7, beat: 0 }, { scene: 0, beat: -1 }, { scene: 0, beat: NaN }]) {
      p.campaign!.checkpoints![1] = c; expect(campaignCheckpoint(p, 1)).toBeUndefined();
    }
    p.campaign!.checkpoints![1] = { scene: 0, beat: 1, position: [-1000, -1000] };
    const restored = make(p); expect(restored.playerTf.x).toBe(CAMPAIGN_ROUTE[0].spawn[0]); expect(restored.storyBeatIndex).toBe(1);
  });
  it('autosaves cleared Mission One fights rather than replaying them on Continue', () => {
    const p = newProfile(), s = make(p); scene(s, 1); s.storyBeatIndex = s.storyScene.beats.findIndex(b => b.encounter);
    const before = s.storyBeatIndex; s.advanceStory();
    for (const enemy of s.aliveEnemies()) s.damageEnemy(enemy, 10000, { source: 'other' });
    s.hitstop = 0; s.step(1 / 60, emptyCommand()); expect(campaignCheckpoint(p, 1)?.beat).toBe(before + 1);
    const resumed = make(p); expect(resumed.storyBeatIndex).toBe(before + 1); expect(resumed.aliveEnemies()).toHaveLength(0);
  });
});
