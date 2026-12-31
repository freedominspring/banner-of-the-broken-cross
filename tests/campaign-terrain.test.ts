import { describe, expect, it } from 'vitest';
import { CampaignSim } from '../src/game/campaign-sim';
import { HUNT_ENCOUNTERS } from '../src/game/mission-two-hunt';
import { stepEnemies } from '../src/game/enemy';
import { muzzle, raycastEnemies, castThread } from '../src/game/guns';
import { stepProjectiles } from '../src/game/projectiles';
import { emptyCommand } from '../src/game/types';
import { Grid } from '../src/engine/grid';
const hunt = () => { const s = new CampaignSim({ hero: 'christian', campaignMission: 2, godMode: true, seed: 31 }); (s as any).setScene(10, false); s.storyBeatIndex = s.storyScene.beats.findIndex(b => b.hunt); return s; };
const ground = (s: CampaignSim, e: number) => { const t = s.world.get(e, 'tf')!; expect(t.y).toBeCloseTo(s.arena.terrainHeight!(t.x, t.z), 10); return t; };
describe('witch-hunt terrain grounding and terrain-relative combat', () => {
  it.each(HUNT_ENCOUNTERS)('grounds every minion at the $id, including respawns, movement and knockback', encounter => {
    const s = hunt(); s.playerTf.x = encounter.x; s.playerTf.z = encounter.z; s.playerTf.y = s.arena.terrainHeight!(encounter.x, encounter.z);
    const enemies = encounter.enemies.map((id, i) => (s.hunt as any).spawn(id, encounter.x + Math.sin(i) * 11, encounter.z + Math.cos(i) * 11) as number);
    expect(enemies.every(e => e >= 0)).toBe(true);
    for (const e of enemies) { const t = ground(s, e); expect(t.py).toBe(t.y); s.world.get(e, 'actor')!.knockX = 5; }
    const first = { ...s.world.get(enemies[0], 'tf')! };
    for (let frame = 0; frame < 90; frame++) { s.rebuildHash(); stepEnemies(s, 1 / 60); for (const e of enemies) ground(s, e); }
    expect(Math.hypot(first.x - s.world.get(enemies[0], 'tf')!.x, first.z - s.world.get(enemies[0], 'tf')!.z)).toBeGreaterThan(.1);
  });
  it('grounds the witch boss and her summoned reinforcements immediately', () => {
    const s = hunt(); const boss = (s.hunt as any).spawn('cultist_invoker', 30, 610, 'hunt:witch', true); expect(ground(s, boss).y).toBeGreaterThan(2);
    for (const id of ['hooded_servant', 'orc_spearman'] as const) ground(s, s.spawnEnemy(id, 35, 600));
    expect(s.world.get(boss, 'enemy')!.model).toBe('ash_witch');
  });
  it('keeps nearest pellet order, ties and the next living target after a kill', () => {
    const s = hunt(); s.arena.terrainHeight = () => 0;
    s.arena.grid.fill(-5, 590, 6, 612, i => { s.arena.grid.solid[i] = 0; s.arena.grid.navCost[i] = 1; });
    const enemies = [604, 599, 599, 601].map(z => s.spawnEnemy('orc_grunt', 0, z));
    const ray = (nearest: boolean) => raycastEnemies(s, [0, .7, 594], [0, 0, 1], 12, undefined, nearest).hits;
    expect(ray(false).map(hit => hit.e)).toEqual([enemies[1], enemies[2], enemies[3], enemies[0]]);
    for (const hit of ray(false)) {
      expect(ray(true)).toEqual([hit]);
      s.world.get(hit.e, 'actor')!.dead = true;
    }
    expect(ray(true)).toEqual([]);
  });
  it.each([-1.5, 0, 3.5])('registers body and head hits relative to enemy feet at elevation %f', y => {
    const s = hunt(); s.arena.terrainHeight = () => y;
    s.arena.grid.fill(-5, 590, 6, 612, i => { s.arena.grid.solid[i] = 0; s.arena.grid.navCost[i] = 1; });
    const e = s.spawnEnemy('orc_grunt', 0, 600), a = s.world.get(e, 'actor')!;
    expect(raycastEnemies(s, [0, y + .7, 594], [0, 0, 1], 12).hits).toContainEqual({ e, t: 6, weak: false });
    expect(raycastEnemies(s, [0, y + a.height - .32, 594], [0, 0, 1], 12).hits).toContainEqual({ e, t: 6, weak: true });
    Object.assign(s.playerTf, { x: 0, z: 594, y }); expect(muzzle(s, s.player, emptyCommand())[1]).toBeCloseTo(y + 1.45);
    (s as any).setHero('natalie'); s.player.radiance = 80; s.player.lockTarget = -1; a.hp = a.maxHp = 10000; a.bound = 100;
    const cmd = { ...emptyCommand(), eyeX: 0, eyeY: y + 1.35, eyeZ: 592 };
    castThread(s, s.player, cmd, false); expect(s.world.query('proj')).toHaveLength(1);
    for (let i = 0; i < 90; i++) { s.rebuildHash(); stepProjectiles(s, 1 / 120); }
    expect(a.hp).toBeLessThan(10000);
  });
  it.each([-1.5, 3.5])('enemy spells originate at elevation %f and strike the raised/lowered player', y => {
    const s = hunt(); s.arena.terrainHeight = () => y; s.opts.godMode = false;
    s.arena.grid.fill(-5, 590, 6, 612, i => { s.arena.grid.solid[i] = 0; s.arena.grid.navCost[i] = 1; });
    Object.assign(s.playerTf, { x: 0, z: 594, y, vx: 0, vz: 0 });
    const e = s.spawnEnemy('cultist_invoker', 0, 600), en = s.world.get(e, 'enemy')!; en.state = 'aim'; en.t = 0;
    const hp = s.playerActor.hp; stepEnemies(s, 1 / 60);
    expect(s.world.get(s.world.query('proj')[0], 'tf')!.y).toBeCloseTo(y + 1.5);
    for (let i = 0; i < 180; i++) stepProjectiles(s, 1 / 120);
    expect(s.playerActor.hp).toBeLessThan(hp);
  });
  it('treats empty collision cells below zero as walkable, not solid air', () => {
    const g = new Grid(-4, -4, 8, 8); g.solid.fill(0); const out = { x: 0, z: 0, hit: false };
    g.collide(1.2, 1.3, .4, out, -1.2); expect(out).toEqual({ x: 1.2, z: 1.3, hit: false });
  });
  it('uses actual wall height for campaign rays, including props below zero and shots above low cover', () => {
    const s = hunt(); s.arena.terrainHeight = () => -2;
    s.arena.grid.fill(-3, 590, 4, 612, i => { s.arena.grid.solid[i] = 0; s.arena.grid.navCost[i] = 1; });
    s.arena.grid.fill(-1, 597, 2, 598, i => { s.arena.grid.solid[i] = -.5; s.arena.grid.navCost[i] = 0; });
    const e = s.spawnEnemy('orc_grunt', 0, 600);
    expect(raycastEnemies(s, [0, -1, 594], [0, 0, 1], 12).hits).toHaveLength(0);
    expect(raycastEnemies(s, [0, -.4, 594], [0, 0, 1], 12).hits[0]?.e).toBe(e);
    s.arena.terrainHeight = () => 3; s.world.get(e, 'tf')!.y = 3;
    s.arena.grid.fill(-1, 597, 2, 598, i => s.arena.grid.solid[i] = 3.3);
    expect(raycastEnemies(s, [0, 4, 594], [0, 0, 1], 12).hits[0]?.e).toBe(e);
  });
  it('keeps potion drops on the same terrain as their defeated enemy', () => {
    const s = hunt(); s.spawnPickup('health', 30, 610, 40); const e = s.world.query('pickup')[0];
    for (let i = 0; i < 180; i++) s.stepPickups(1 / 60);
    expect(s.world.get(e, 'tf')!.y).toBeCloseTo(s.arena.terrainHeight!(30, 610) + .35);
  });
});
