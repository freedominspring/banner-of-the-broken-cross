import { describe, expect, it, vi } from 'vitest';
import { CampaignSim } from '../src/game/campaign-sim';
import { stormHeight } from '../src/game/campaign-vision';
import { currentObjective } from '../src/game/objectives';
import { buildCampaignCell } from '../src/game/campaign-cells';
import { buildWorldMesh } from '../src/game/render/world-mesh';
import { appendVisionMesh, drawVisionLeviathans, visionScene } from '../src/game/render/campaign-vision';
import { MeshBuilder } from '../src/engine/render/mesh';
import { emptyCommand } from '../src/game/types';
import { spawnCompanions } from '../src/game/companions';
import { swimThroughVision } from './helpers/vision';

function vision(kind: 'teacher' | 'natalie' = 'teacher') {
  const sim = new CampaignSim({ hero: 'bard', seed: 42 });
  (sim as any).setScene(kind === 'teacher' ? 2 : 5, false);
  sim.storyBeatIndex = sim.storyScene.beats.findIndex(b => b.vision === kind);
  sim.step(1 / 60, emptyCommand()); return sim;
}
function untilStorm(sim: CampaignSim) {
  for (let i = 0; i < 200 && !sim.vision.swimming; i++) sim.step(0.1, emptyCommand());
}

describe('Christian’s playable Storm visions', () => {
  it('seals only the dream copy of Christian’s room, shows rising water and cannot be skipped by A', () => {
    const sim = vision(), v = sim.vision, beat = sim.storyBeatIndex;
    expect(sim.arena.campaignCell).toBe('dream-room'); expect(sim.storyActors).toHaveLength(0);
    expect(sim.arena.grid.solidAt(0, 116.5)).toBeGreaterThan(3);
    expect(buildCampaignCell('camp-barracks').grid.solidAt(0, 116.5)).toBe(0);
    const cmd = emptyCommand(); cmd.moveY = 1; cmd.jump = cmd.interactPress = true; cmd.ability1 = cmd.light = true;
    const low = v.waterLevel;
    for (let i = 0; i < 120; i++) sim.step(0.1, cmd);
    expect(v.waterLevel).toBeGreaterThan(low + 2); expect(sim.playerTf.z).toBeLessThan(116);
    expect(sim.storyBeatIndex).toBe(beat); expect(sim.player.attack).toBeNull(); expect(sim.toSpawn).toBe(0);
    for (let i = 0; i < 41; i++) sim.step(0.1, emptyCommand());
    expect(v.black).toBe(true);
    untilStorm(sim); expect(sim.arena.campaignCell).toBe('storm'); expect(v.swimming).toBe(true);
  });
  it('uses real horizontal swimming and matching buoyancy without health, spells or currency costs', () => {
    const sim = vision(), hp = sim.playerActor.hp, focus = sim.player.focus, gold = sim.rewards.profile.silver;
    untilStorm(sim);
    const before = { ...sim.playerTf }, cmd = emptyCommand(); cmd.moveY = 1; cmd.jump = true; cmd.ability1 = cmd.light = true;
    for (let i = 0; i < 60; i++) sim.step(1 / 60, cmd);
    expect(sim.playerTf.z - before.z).toBeCloseTo(5);
    expect(sim.playerTf.y).toBeCloseTo(stormHeight(sim.playerTf.x, sim.playerTf.z, sim.time));
    expect(sim.playerActor.hp).toBe(hp); expect(sim.player.focus).toBe(focus); expect(sim.rewards.profile.silver).toBe(gold);
    expect(sim.player.attack).toBeNull(); expect(sim.aliveEnemies()).toHaveLength(0);
    expect(currentObjective(sim)?.title).toContain('Swim'); expect(currentObjective(sim)?.target?.y).toBeCloseTo(stormHeight(0, 22, sim.time));
  });
  it('requires swimming to a clearly marked target, not waiting or confirming anywhere', () => {
    const sim = vision(); untilStorm(sim);
    const stage = sim.vision.stageIndex, cmd = emptyCommand(); cmd.interactPress = cmd.jump = true;
    for (let i = 0; i < 110; i++) sim.step(0.1, cmd);
    expect(sim.vision.stageIndex).toBe(stage); expect(sim.storySceneIndex).toBe(2);
    expect(currentObjective(sim)?.instruction).toContain('Swim into the gold light');
    swimThroughVision(sim); expect(sim.storyScene.zone).toBe('hillside'); expect(sim.player.hero).toBe('christian');
    expect(sim.storyScene.beats.filter(b => b.speaker === 'Jesus')).toHaveLength(8);
    expect(sim.storyScene.beats.some(b => b.encounter)).toBe(false);
    expect(sim.rewards.profile.heroes.christian.xp).toBeGreaterThan(0);
  });
  it('stages Natalie on a separate later night with her own swimming and dispersal', () => {
    const sim = vision('natalie');
    expect(sim.storyScene.zone).toBe('ontario'); expect(sim.vision.kind).toBe('natalie'); expect(sim.vision.black).toBe(true);
    for (let i = 0; i < 240 && sim.vision.phase !== 'woman'; i++) {
      const target = sim.vision.target, cmd = emptyCommand();
      if (target) { const dx = target.x - sim.playerTf.x, dz = target.z - sim.playerTf.z, d = Math.hypot(dx, dz); cmd.moveX = -dx / Math.max(d, 1); cmd.moveY = dz / Math.max(d, 1); }
      sim.step(0.1, cmd);
    }
    const first = sim.vision.woman!; expect(first).not.toBeNull();
    sim.step(1, emptyCommand()); expect(sim.vision.woman!.z).toBeLessThan(first.z);
    expect(sim.vision.stage.text).toContain('Neither knows the other’s name');
    swimThroughVision(sim); expect(sim.storyScene.zone).toBe('basement'); expect(sim.player.hero).toBe('natalie');
    expect(sim.party.friends).toHaveLength(4); expect(sim.vision.active).toBe(false);
  });
  it('keeps human Player Two moving in the water without adding an AI companion', () => {
    const sim = vision(); spawnCompanions(sim, [{ hero: 'natalie', human: true, level: 1 }], 0);
    const c = sim.companions[0], tf = sim.world.get(c.e, 'tf')!, cmd = emptyCommand(); cmd.moveX = -1;
    sim.vision.elapsed = 12; sim.step(0.1, emptyCommand(), cmd);
    expect(tf.y).toBeCloseTo(sim.playerTf.y);
    sim.vision.elapsed = 16; sim.step(0.1, emptyCommand(), cmd);
    const frozen = { ...tf }; sim.step(0.1, emptyCommand(), cmd);
    expect(tf).toEqual(frozen);
    untilStorm(sim); const x = tf.x;
    sim.step(0.5, emptyCommand(), cmd);
    expect(tf.x).toBeGreaterThan(x); expect(tf.y).toBeCloseTo(stormHeight(tf.x, tf.z, sim.time)); expect(c.human).toBe(true);
  });
  it('builds bounded, animated Storm scenery and honors reduced lightning flashes', () => {
    const sim = vision(); untilStorm(sim);
    const sea = buildWorldMesh(sim.arena), m = new MeshBuilder();
    appendVisionMesh(m, sim.vision, sim.time, sim.playerTf);
    expect(sea.count).toBeGreaterThan(50000); expect(m.count).toBeGreaterThan(2000); expect(m.count).toBeLessThan(65000);
    expect(m.data.every(Number.isFinite)).toBe(true);
    const next = new MeshBuilder(); appendVisionMesh(next, sim.vision, sim.time + 1, sim.playerTf, false);
    expect(next.data).not.toEqual(m.data);
    const reduced = visionScene(sim.vision, false).sunCol;
    sim.vision.age = 0.35;
    expect(visionScene(sim.vision, false).sunCol).toEqual(reduced);
    expect(visionScene(sim.vision, true).sunCol[0]).toBeGreaterThan(visionScene(sim.vision, false).sunCol[0]);
  });
  it.each([['teacher', 3], ['natalie', 2]] as const)('draws the three original skeletal serpents in the %s vision only at sea', (kind, stageIndex) => {
    const sim = vision(kind), v = sim.vision;
    const models = { actor: vi.fn() };
    if (kind === 'teacher') {
      drawVisionLeviathans(models, v, 0);
      expect(models.actor).not.toHaveBeenCalled();
    }
    untilStorm(sim);
    v.stageIndex = stageIndex;
    v.elapsed = 5;
    drawVisionLeviathans(models, v, 0);
    expect(models.actor.mock.calls).toEqual([
      [900010, 'leviathan', 'idle', Math.PI, -38, 7, 78, [1, 1, 1, 1], 0, 2.3],
      [900011, 'leviathan', 'idle', Math.PI, 77, -1 + Math.sin(1) * 2, 160, [1, 1, 1, 1], 0, 3.2],
      [900012, 'leviathan', 'idle', Math.PI, -140, -4.2 + Math.sin(2) * 2, 230, [1, 1, 1, 1], 0, 4.2],
    ]);
    models.actor.mockClear();
    v.reset();
    drawVisionLeviathans(models, v, 0);
    expect(models.actor).not.toHaveBeenCalled();
  });
});
