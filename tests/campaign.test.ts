import { describe, expect, it } from 'vitest';
import { CAMPAIGN_MISSIONS, CAMPAIGN_MISSION_ONE, missionIsLaunchable } from '../src/game/campaign';
import { CAMPAIGN_CHARACTER_BIBLE, CAMPAIGN_ROUTE, CAMPAIGN_STORY } from '../src/game/campaign-story';
import { CampaignSim } from '../src/game/campaign-sim';
import { arcanaHealthRegenFraction } from '../src/game/arcana-regeneration';
import { LOOKS } from '../src/engine/render/sprites';
import { buildCampaignTavern } from '../src/game/map';
import { buildWorldMesh } from '../src/game/render/world-mesh';
import { migrate, newProfile } from '../src/game/meta/save';
import { emptyCommand } from '../src/game/types';
import { FlowField } from '../src/engine/grid';
import { CAMPAIGN_CELLS, buildCampaignCell, type CampaignCellId } from '../src/game/campaign-cells';
import { lastWorldStats } from '../src/game/render/world-mesh';
import { swimThroughVision } from './helpers/vision';

function advanceCampaign(sim: CampaignSim, stopAtScene: number = CAMPAIGN_ROUTE.length) {
  for (let guard = 0; guard < 1200 && sim.phase !== 'over' && sim.storySceneIndex < stopAtScene; guard++) {
    if (sim.vision.active || sim.storyBeat.vision) { swimThroughVision(sim); continue; }
    if (sim.pendingChoice) { sim.chooseStoryOption(0); continue; }
    if (sim.aliveEnemies().length) {
      for (const enemy of sim.aliveEnemies()) sim.damageEnemy(enemy, 10000, { source: 'other' });
      sim.step(1 / 60, emptyCommand());
      continue;
    }
    const visit = sim.storyBeat.visit;
    if (visit) {
      sim.playerTf.x = sim.playerTf.px = visit.x;
      sim.playerTf.z = sim.playerTf.pz = visit.z;
      if (visit.party) for (const friend of sim.party.friends) { friend.x = visit.x + 1; friend.z = visit.z; }
    }
    const next = emptyCommand(); next.interactPress = true; sim.step(1 / 60, next);
  }
}

/** Follow cell centres using ordinary ground movement, never teleport or jump. */
function walkGridPath(sim: CampaignSim, x: number, z: number) {
  const grid = sim.arena.grid, flow = new FlowField(grid); flow.build(x, z);
  const walkTo = (wx: number, wz: number) => {
    for (let frame = 0; frame < 180; frame++) {
      const dx = wx - sim.playerTf.x, dz = wz - sim.playerTf.z, d = Math.hypot(dx, dz);
      if (d < 0.13) return;
      const cmd = emptyCommand(); cmd.moveX = -dx / d; cmd.moveY = dz / d;
      sim.step(1 / 60, cmd);
    }
    throw new Error(`${sim.storyScene.id}: blocked walking to ${wx},${wz} at ${sim.playerTf.x},${sim.playerTf.z}`);
  };
  for (let step = 0; step < 400; step++) {
    const cx = grid.cx(sim.playerTf.x), cz = grid.cz(sim.playerTf.z), current = grid.idx(cx, cz);
    if (current === grid.cellAt(x, z)) { walkTo(grid.x0 + cx + 0.5, grid.z0 + cz + 0.5); return; }
    const next = [[-1, 0], [1, 0], [0, -1], [0, 1]].map(([dx, dz]) => [cx + dx, cz + dz]).filter(([nx, nz]) => grid.inside(nx, nz) && grid.navCost[grid.idx(nx, nz)] > 0 && flow.dist[grid.idx(nx, nz)] < flow.dist[current]).sort((a, b) => flow.dist[grid.idx(a[0], a[1])] - flow.dist[grid.idx(b[0], b[1])])[0];
    if (!next) throw new Error(`No walking path in ${sim.storyScene.id} to ${x},${z}`);
    walkTo(grid.x0 + next[0] + 0.5, grid.z0 + next[1] + 0.5);
  }
  throw new Error('Campaign walking path exceeded its safety bound');
}

describe('campaign chapter map', () => {
  it('contains both books and exposes Missions 01–03 as developed', () => {
    expect(CAMPAIGN_MISSIONS).toHaveLength(80);
    expect(CAMPAIGN_MISSIONS[0]).toMatchObject({ id: 1, book: 1, developed: true });
    expect(CAMPAIGN_MISSIONS[39]).toMatchObject({ id: 40, book: 1, developed: false });
    expect(CAMPAIGN_MISSIONS[40]).toMatchObject({ id: 41, book: 2, developed: false });
    expect(missionIsLaunchable(1)).toBe(true);
    expect(missionIsLaunchable(2)).toBe(true);
    expect(missionIsLaunchable(3)).toBe(true);
    expect(CAMPAIGN_MISSIONS.slice(3).every(m => !m.developed)).toBe(true);
  });
  it('defines the playable prologue and chapter-one flow in the book’s seven-location sequence', () => {
    expect(CAMPAIGN_MISSION_ONE.subtitle).toContain('Chapter One');
    expect(CAMPAIGN_MISSION_ONE.stages).toHaveLength(7);
    expect(CAMPAIGN_MISSION_ONE.stages[0].name).toContain('Tavern');
    expect(CAMPAIGN_MISSION_ONE.initialHero).toBe('bard');
    expect(CAMPAIGN_ROUTE.map(s => s.id)).toEqual(['prologue-tavern', 'prologue-alley', 'chapter-one-christian-room', 'chapter-one-hillside', 'chapter-one-council', 'chapter-one-ontario', 'chapter-one-new-york']);
    expect(CAMPAIGN_STORY[0].beats.find(b => b.speaker === 'Thomas Eionling')).toBeUndefined();
    expect(CAMPAIGN_STORY[1].beats.find(b => b.speaker === 'Bard-prophet' && b.text.includes('suffering'))).toBeDefined();
    expect(CAMPAIGN_ROUTE[4].beats.some(b => b.speaker === 'Wayward Prince')).toBe(true);
    expect(CAMPAIGN_ROUTE[5].beats.some(b => b.text.includes('The stone?'))).toBe(true);
    expect(CAMPAIGN_ROUTE[6].beats.some(b => b.text.includes('For thee and for myself no quiet find'))).toBe(true);
    expect(CAMPAIGN_ROUTE[3].beats.some(b => b.speaker === 'Jesus')).toBe(true);
    expect(CAMPAIGN_ROUTE[6].beats.filter(b => b.speaker === 'Natalie').length).toBeGreaterThan(15);
    expect(CAMPAIGN_ROUTE.every(scene => scene.beats.length >= 10)).toBe(true);
    expect(CAMPAIGN_ROUTE.flatMap(scene => scene.beats).filter(beat => beat.visit).length).toBeGreaterThanOrEqual(10);
    expect(CAMPAIGN_ROUTE.flatMap(scene => scene.beats).filter(beat => beat.encounter).length).toBeGreaterThanOrEqual(2);
  });
  it('puts Christian inside the Ontario camp and stages Jesus with disciples above him', () => {
    const camp = CAMPAIGN_ROUTE[2];
    expect(camp.hero).toBe('christian');
    expect(camp.zone).toBe('camp-barracks');
    expect(camp.spawn[1]).toBeGreaterThan(108);
    expect(camp.spawn[1]).toBeLessThan(118);
    const hillside = CAMPAIGN_ROUTE[3];
    expect(hillside.zone).toBe('hillside');
    expect(hillside.hero).toBe('christian');
    const jesus = hillside.actors.find(actor => actor.id === 'teacher');
    const disciples = hillside.actors.filter(actor => actor.id.startsWith('disciple_'));
    expect(jesus?.name).toBe('Jesus');
    expect(disciples.length).toBeGreaterThanOrEqual(8);
    expect(jesus!.y).toBeGreaterThan(4);
    expect(hillside.spawn[1]).toBeLessThan(Math.min(jesus!.z, ...disciples.map(actor => actor.z)));
  });
  it('places Christian’s barracks-window objective on reachable interior floor', () => {
    const scene = CAMPAIGN_ROUTE.find(candidate => candidate.id === 'chapter-one-christian-room')!;
    const visit = scene.beats.find(beat => beat.visit?.area.includes('window'))!.visit!;
    const grid = buildCampaignCell('camp-barracks').grid;
    expect(visit.x).toBeGreaterThan(0); // the furnace and window are on the east side
    expect(grid.solidAt(visit.x, visit.z)).toBe(0);
    expect(Math.hypot(visit.x - scene.spawn[0], visit.z - scene.spawn[1])).toBeLessThan(6);
  });
  it('lets Christian walk through the barracks doorway and reach the outside bench without jumping', () => {
    const sim = new CampaignSim({ hero: 'christian', seed: 7, difficulty: 'pilgrim' });
    advanceCampaign(sim, 2); // Only the preceding scenes use the teleporting story helper.
    const flow = new FlowField(sim.arena.grid);
    flow.build(0, 118.5);
    expect.soft(Number.isFinite(flow.dist[sim.arena.grid.cellAt(sim.playerTf.x, sim.playerTf.z)]), 'spawn must connect to the yard').toBe(true);
    const walkTo = (x: number, z: number) => {
      for (let frame = 0; frame < 600; frame++) {
        const dx = x - sim.playerTf.x, dz = z - sim.playerTf.z, distance = Math.hypot(dx, dz);
        if (distance < 0.15) break;
        const cmd = emptyCommand();
        cmd.moveX = -dx / distance; cmd.moveY = dz / distance; // camera yaw 0 faces +Z
        sim.step(1 / 60, cmd);
      }
      expect(Math.hypot(x - sim.playerTf.x, z - sim.playerTf.z), `walk to (${x}, ${z}) from (${sim.playerTf.x}, ${sim.playerTf.z})`).toBeLessThan(0.15);
      expect(sim.playerTf.y).toBe(0);
    };
    walkTo(4.35, 113.5); // window inside the room
    walkTo(0, 113.5);
    walkTo(0, 118.5); // cross the real doorway, using movement and collision
    walkTo(8, 118.5);
    walkTo(8, 113); // bench outside the east wall
    walkTo(8, 118.5);
    walkTo(0, 118.5);
    walkTo(0, 117); // return to the inspection-line objective
  });
  it('keeps recurring characters tied to canonical, stable sprite identifiers', () => {
    for (const [key, character] of Object.entries(CAMPAIGN_CHARACTER_BIBLE)) {
      expect(character.sprite.length, key).toBeGreaterThan(0);
      expect(character.anchor.length, key).toBeGreaterThan(20);
    }
    expect(CAMPAIGN_CHARACTER_BIBLE.bard.sprite).toBe('bard');
    expect(CAMPAIGN_CHARACTER_BIBLE.christian.sprite).toBe('christian');
    expect(CAMPAIGN_CHARACTER_BIBLE.natalie.sprite).toBe('natalie');
    expect(CAMPAIGN_CHARACTER_BIBLE.wayward.sprite).toBe('wayward');
    const storySprites = new Set(Object.values(CAMPAIGN_STORY).flatMap(scene => scene.actors.map(actor => actor.id)));
    expect([...storySprites].filter(id => !LOOKS[id])).toEqual([]);
  });
  it('migrates campaign seals without breaking older profiles', () => {
    expect(newProfile().campaign).toEqual({ completed: [] });
    expect(migrate({ version: 3, campaign: { completed: [1, 1, 81, 'bad', 40] } }).campaign).toEqual({ completed: [1, 40] });
    expect(migrate({ version: 3 }).campaign).toEqual({ completed: [] });
  });
  it('runs an authored story with no Horde wave spawning and changes hero by scene', () => {
    const sim = new CampaignSim({ hero: 'christian', seed: 7, difficulty: 'pilgrim', companions: [{ hero: 'wayward', level: 3 }] });
    expect(sim.phase).toBe('combat');
    expect(sim.round).toBe(1);
    expect(sim.toSpawn).toBe(0);
    expect(sim.companions).toHaveLength(0);
    expect(sim.player.hero).toBe('bard');
    expect(sim.arena.campaignCell).toBe('tavern');
    expect(sim.playerTf.x).toBe(0);
    expect(sim.playerTf.z).toBe(3);
    expect(sim.storyActors.some(actor => actor.id === 'tavern_seamstress')).toBe(true);
    const enter = emptyCommand(); enter.jump = true; sim.step(1 / 60, enter);
    expect(sim.storyBeatIndex).toBe(1);
    advanceCampaign(sim, 1);
    expect(sim.storySceneIndex).toBe(1);
    expect(sim.storyAdvanceCount).toBeGreaterThan(1);
    expect(sim.player.hero).toBe('bard');
    advanceCampaign(sim);
    expect(sim.phase).toBe('over');
    expect(sim.outcome).toBe('extracted');
    expect(sim.player.hero).toBe('natalie');
    expect(sim.world.query('enemy')).toHaveLength(0);
  });
  it.each(Object.keys(CAMPAIGN_CELLS).filter(id => !id.startsWith('m2-') && !id.startsWith('m3-')) as CampaignCellId[])('builds %s as its own expanded world without library geometry', id => {
    const arena = buildCampaignCell(id), other = buildCampaignCell(id);
    expect(arena.grid).not.toBe(other.grid);
    expect(arena.backdrop).toBe('none'); expect(arena.campaignCell).toBe(id);
    expect(arena.zones!.every(zone => zone.id === id || zone.id.startsWith(`${id}-`))).toBe(true);
    expect(arena.grid.navCost.filter(cost => cost > 0).length).toBeGreaterThan(id === 'dream-room' ? 20 : 1000);
    const mesh = buildWorldMesh(arena);
    expect(mesh.count).toBeGreaterThan(id === 'dream-room' ? 300 : 3000);
    expect(lastWorldStats.galleries).toBe(0); expect(lastWorldStats.tallCells).toBe(0);
    let minY = Infinity, books = 0;
    for (let i = 0; i < mesh.data.length; i += 11) { minY = Math.min(minY, mesh.data[i + 1]); if (mesh.data[i + 10] === 3) books++; }
    expect(minY).toBeGreaterThanOrEqual(-0.3); expect(books).toBe(0);
    const flow = new FlowField(arena.grid); flow.build(...arena.startPos!);
    for (const [name, x, z] of CAMPAIGN_CELLS[id].landmarks) expect(Number.isFinite(flow.distAt(x, z)), `${id}: ${name} must be reachable`).toBe(true);
  });
  it('replaces cell state at every scene change and preserves the hero’s health', () => {
    // Separate the scene handoff from the healing applied by live simulation
    // ticks. Dialogue and choices can also change the hero's maximum HP.
    let transitions = 0, expectedFraction = .5;
    class SceneProbe extends CampaignSim {
      override stepDirector(dt: number) {
        const scene = this.storySceneIndex, fraction = this.playerActor.hp / this.playerActor.maxHp;
        super.stepDirector(dt);
        if (this.storySceneIndex !== scene) {
          transitions++;
          expect(this.playerActor.hp).toBe(this.playerActor.maxHp * fraction);
        }
      }
      protected override stepLocal(dt: number) {
        expectedFraction += arcanaHealthRegenFraction(this.opts.heroAttributes.magic) * dt;
        super.stepLocal(dt);
      }
    }
    const sim = new SceneProbe({ hero: 'bard' });
    const oldArena = sim.arena, oldFlow = sim.flow;
    sim.playerActor.hp = sim.playerActor.maxHp / 2;
    sim.hazards.push({ kind: 'fire', x: 0, z: 3, r: 1, life: 100, maxLife: 100, dps: 0, team: 1 });
    advanceCampaign(sim, 1);
    expect(sim.arena).not.toBe(oldArena); expect(sim.flow).not.toBe(oldFlow);
    expect(sim.arena.campaignCell).toBe('alley'); expect(sim.hazards).toHaveLength(0);
    expect(transitions).toBe(1);
    expect(expectedFraction).toBeGreaterThan(.5);
    expect(sim.playerActor.hp).toBeCloseTo(sim.playerActor.maxHp * expectedFraction, 10);
    expect(sim.arena.grid.solidAt(0, 3)).toBeGreaterThan(0);
  });
  it('keeps every story objective and fight spawn connected to its cell entrance', () => {
    for (const scene of CAMPAIGN_ROUTE) {
      const arena = buildCampaignCell(scene.zone as CampaignCellId), flow = new FlowField(arena.grid);
      flow.build(...scene.spawn);
      for (const beat of scene.beats) {
        if (beat.visit) expect(Number.isFinite(flow.distAt(beat.visit.x, beat.visit.z)), `${scene.id}: ${beat.visit.area}`).toBe(true);
        for (const [, x, z] of beat.encounter?.enemies ?? []) expect(Number.isFinite(flow.distAt(x, z)), `${scene.id}: fight at ${x},${z}`).toBe(true);
      }
    }
  });
  it('completes every scene with real ground movement and climbs the visible hillside', () => {
    const sim = new CampaignSim({ hero: 'bard', seed: 7, godMode: true });
    const cells = new Set<string>(); let climbed = false;
    for (let guard = 0; guard < 1000 && sim.phase !== 'over'; guard++) {
      if (sim.vision.active || sim.storyBeat.vision) { swimThroughVision(sim); continue; }
      if (sim.pendingChoice) { sim.chooseStoryOption(0); continue; }
      cells.add(sim.arena.campaignCell!);
      if (sim.aliveEnemies().length) {
        for (const enemy of sim.aliveEnemies()) sim.damageEnemy(enemy, 10000, { source: 'other' });
        sim.hitstop = 0; sim.step(1 / 60, emptyCommand()); continue;
      }
      const visit = sim.storyBeat.visit;
      if (visit) {
        walkGridPath(sim, visit.x, visit.z);
        expect(Math.hypot(sim.playerTf.x - visit.x, sim.playerTf.z - visit.z)).toBeLessThan(visit.radius ?? 2.5);
        if (sim.arena.campaignCell === 'hillside' && visit.z >= 207 && visit.z <= 220) { expect(sim.playerTf.y).toBeCloseTo(4.38, 1); climbed = true; }
        if (visit.party) for (let frame = 0; frame < 1200 && !sim.party.ready(!!visit.concealed); frame++) sim.step(1 / 60, emptyCommand());
      }
      const next = emptyCommand(); next.interactPress = true; sim.step(1 / 60, next);
    }
    expect(cells.size).toBe(7); expect(climbed).toBe(true); expect(sim.outcome).toBe('extracted');
  });
});
