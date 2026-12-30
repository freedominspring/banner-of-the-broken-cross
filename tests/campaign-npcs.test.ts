import { describe, expect, it } from 'vitest';
import { CAMPAIGN_ROUTE } from '../src/game/campaign-story';
import { CampaignSim } from '../src/game/campaign-sim';
import { npcRoutine, storySpeaker } from '../src/game/campaign-npcs';
import { findObjectiveRoute } from '../src/game/objectives';
import { emptyCommand } from '../src/game/types';
import { Sim } from '../src/game/sim';

const atScene = (index: number) => { const sim = new CampaignSim({ hero: 'bard', seed: 53 }); (sim as any).setScene(index, false); return sim; };
function perform(sim: CampaignSim, seconds: number) {
  for (let i = 0; i < seconds * 30; i++) { sim.time += 1 / 30; sim.party.step(1 / 30); sim.npcs.step(1 / 30); }
}

describe('scene-local campaign NPC performances', () => {
  it.each(CAMPAIGN_ROUTE.map((scene, index) => [scene.zone, index] as const))('assigns every %s actor a real action loop and reachable blocking', (_zone, index) => {
    const sim = atScene(index), grid = sim.arena.grid;
    for (const actor of sim.storyActors) {
      const job = npcRoutine(sim.storyScene.zone, actor);
      expect(job.role, actor.id).toBeTruthy(); expect(job.cues.length).toBeGreaterThan(0);
      expect(actor.performance?.role).toBe(job.role);
      for (const cue of job.cues) {
        expect(cue.seconds).toBeGreaterThan(0);
        const [x, z] = cue.mark ?? [actor.x + (cue.offset?.[0] ?? 0), actor.z + (cue.offset?.[1] ?? 0)];
        const contact = { x: 0, z: 0, hit: false }; grid.collide(x, z, .3, contact);
        expect(contact.hit, `${actor.id}: ${cue.name} must not stand in scenery`).toBe(false);
        expect(findObjectiveRoute(grid, actor, { x, z, radius: .85 }, .3).length, `${actor.id}: ${cue.name} at ${x},${z}`).toBeGreaterThan(0);
      }
    }
  });
  it.each([0, 1, 2, 3, 4, 5, 6])('moves the cast in scene %s without creating enemies, rewards or advancing dialogue', index => {
    const sim = atScene(index), start = sim.storyActors.map(a => [a.x, a.z]), beat = sim.storyBeatIndex, xp = sim.rewards.profile.xp;
    perform(sim, 24);
    expect(sim.storyActors.some((a, i) => Math.hypot(a.x - start[i][0], a.z - start[i][1]) > .25)).toBe(true);
    expect(sim.storyBeatIndex).toBe(beat); expect(sim.aliveEnemies()).toHaveLength(0); expect(sim.toSpawn).toBe(0); expect(sim.rewards.profile.xp).toBe(xp);
    for (const a of sim.storyActors) expect([a.x, a.y, a.z, a.yaw, a.animSpeed].every(n => Number.isFinite(n))).toBe(true);
  });
  it('recognizes article variants and stops a speaker’s work loop until the line ends', () => {
    const sim = atScene(4), actor = sim.storyActors.find(a => a.id === 'wayward')!;
    expect(storySpeaker(sim.storyActors, 'Wayward Prince')).toBe(actor);
    sim.storyBeatIndex = sim.storyScene.beats.findIndex(b => b.speaker === 'Wayward Prince');
    const before = [actor.x, actor.z]; perform(sim, 4);
    expect([actor.x, actor.z]).toEqual(before); expect(actor.anim).toBe('talk'); expect(actor.performance?.owner).toBe('dialogue');
    sim.storyBeatIndex = 0; perform(sim, 8); expect(actor.performance?.owner).toBe('routine');
    const basement = atScene(6); expect(storySpeaker(basement.storyActors, 'A teenager')?.id).toBe('basement_youth'); expect(storySpeaker(basement.storyActors, 'Another friend')?.id).toBe('basement_friend');
  });
  it('keeps both watchmen independent and stages their reaction to the storm', () => {
    const sim = atScene(0), guards = sim.storyActors.filter(a => a.id === 'tavern_watchman');
    sim.storyBeatIndex = sim.storyScene.beats.findIndex(b => b.text.includes('gust snuffs'));
    perform(sim, 12);
    expect(guards.every(a => a.performance?.owner === 'story')).toBe(true);
    expect(Math.hypot(guards[0].x - guards[1].x, guards[0].z - guards[1].z)).toBeGreaterThan(4);
    expect(guards.every(a => a.z < -10)).toBe(true);
  });
  it('preserves story move marks over a following party and pauses all routines without a simulation tick', () => {
    const sim = atScene(1), thomas = sim.storyActors[0]; sim.party.action('party-follow'); thomas.target = [7, 47];
    perform(sim, 8); expect(thomas.target).toBeUndefined(); expect(thomas.performance?.owner).toBe('party');
    const snapshot = JSON.stringify(sim.storyActors), time = sim.npcs.elapsed;
    sim.phase = 'over'; sim.step(1, emptyCommand());
    expect(JSON.stringify(sim.storyActors)).toBe(snapshot); expect(sim.npcs.elapsed).toBe(time);
    (sim as any).setScene(1, false); expect(sim.npcs.elapsed).toBe(0); expect(sim.storyActors[0].x).toBe(CAMPAIGN_ROUTE[1].actors[0].x);
  });
  it('keeps Jesus at the hilltop and every listener still during the sermon', () => {
    const sim = atScene(3); sim.storyBeatIndex = sim.storyScene.beats.findIndex(b => b.speaker === 'Jesus');
    const positions = sim.storyActors.map(a => [a.x, a.z]); perform(sim, 10);
    expect(sim.storyActors.map(a => [a.x, a.z])).toEqual(positions);
    expect(sim.storyActors.find(a => a.id === 'teacher')?.anim).toBe('talk'); expect(sim.aliveEnemies()).toHaveLength(0);
  });
  it('keeps the Lothen formation authoritative and returns all four friends to the placed circle', () => {
    const sim = atScene(6); sim.party.action('lothen-carry'); perform(sim, 4);
    expect(sim.party.friends.every(a => a.performance?.owner === 'party')).toBe(true);
    sim.party.action('lothen-place'); sim.playerTf.x = 0; sim.playerTf.z = 166; perform(sim, 35);
    expect(sim.party.friends.every(a => Math.hypot(a.x, a.z - 166) < 3.5)).toBe(true);
    expect(sim.party.friends.every(a => sim.party.concealed(a.x, a.z))).toBe(true);
  });
  it('does not attach campaign routines or gates to Horde', () => {
    const sim = new Sim({ hero: 'christian' }); expect('npcs' in sim).toBe(false);
    for (let i = 0; i < 361; i++) sim.step(1 / 60, emptyCommand());
    expect(sim.phase).toBe('combat');
  });
});
