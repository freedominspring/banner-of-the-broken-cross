// v0.9 deeper skill nodes: every hero's tree has talents that change play, and each talent does what it says.
import { describe, it, expect } from 'vitest';
import { Sim } from '../src/game/sim';
import { emptyCommand } from '../src/game/types';
import { playerTakeHit } from '../src/game/player';
import { SKILL_NODES } from '../src/game/meta/skills';
import { TALENTS } from '../src/game/data/talents';
import { onFinisher, onRepair, onPlayerKill, circleSecs } from '../src/game/talents';
import { HERO_IDS, type HeroId } from '../src/game/data/heroes';
import { compActor } from '../src/game/companions';

const mk = (hero: HeroId, skills: string[], extra = {}) => { const s = new Sim({ hero, seed: 5, skills, ...extra }); s.skipIntermission(); return s; };
const enemyAt = (s: Sim, dx: number) => { const e = s.spawnEnemy('orc_grunt', s.playerTf.x + dx, s.playerTf.z); s.step(1 / 60, emptyCommand()); const t = s.world.get(e, 'tf')!; t.x = s.playerTf.x + dx; t.z = s.playerTf.z; s.world.get(e, 'enemy')!.state = 'chase'; return e; };
const parry = (s: Sim, from: number) => { s.player.state = 'free'; s.player.parryT = 0; s.playerTf.yaw = Math.PI / 2; const et = s.world.get(from, 'tf')!; return playerTakeHit(s, from, 10, { fromX: et.x, fromZ: et.z }); };
const dodge = (s: Sim) => { s.player.state = 'dodge'; s.player.iframes = 0.2; s.player.perfectDodgeCd = 0; return playerTakeHit(s, null, 10, { fromX: s.playerTf.x + 1, fromZ: s.playerTf.z }); };

describe('talent nodes', () => {
  it('every hero has at least one talent node, every flag has a text and a hook', () => {
    for (const h of HERO_IDS) expect(SKILL_NODES.some(n => n.hero === h && n.flag), h).toBe(true);
    for (const n of SKILL_NODES) if (n.flag) expect(TALENTS[n.flag], n.flag).toBeTruthy();
    expect(new Set(SKILL_NODES.filter(n => n.flag).map(n => n.flag)).size).toBe(Object.keys(TALENTS).length);
  });
  it('parry talents: ember (burn), footnote (reveal + bind), crystal (ward)', () => {
    const a = mk('christian', ['christian_ember_parry']); const e = enemyAt(a, 1.2); expect(parry(a, e)).toBe('perfect'); expect(a.world.get(e, 'actor')!.burn).toBeGreaterThan(0);
    const b = mk('natalie', ['natalie_footnote']); const f = enemyAt(b, 1.2); parry(b, f); expect(b.world.get(f, 'actor')!.bound).toBeGreaterThan(0); expect(b.world.get(f, 'actor')!.reveal).toBeGreaterThan(0);
    const c = mk('aseel', ['aseel_crystal']); const g = enemyAt(c, 1.2); parry(c, g); expect(c.player.mercyShield).toBe(25);
    const d = mk('christian', []); const h = enemyAt(d, 1.2); parry(d, h); expect(d.world.get(h, 'actor')!.burn).toBe(0);
  });
  it('dodge talents: second wind, overcharge, smoke, unfold', () => {
    const a = mk('wayward', ['wayward_second_wind']); a.player.stamina = 10; dodge(a); expect(a.player.stamina).toBe(50); expect(a.player.grief).toBeGreaterThanOrEqual(15);
    const b = mk('kayfa', ['kayfa_overcharge']); const r0 = b.player.focus; dodge(b); expect(b.player.focus).toBeGreaterThan(r0);
    const c = mk('amara', ['amara_smoke']); dodge(c); expect(c.player.stealthT).toBe(2);
    const d = mk('walter', ['walter_unfold']); const e = enemyAt(d, 1.5); dodge(d); expect(d.world.get(e, 'actor')!.knockX).toBeGreaterThan(5);
  });
  it('finisher, repair, kill and circle talents', () => {
    const a = mk('wayward', ['wayward_bow']); onFinisher(a); expect(a.player.iframes).toBe(1.5);
    const b = mk('edmund', ['edmund_rivet']); const e = enemyAt(b, 2); onFinisher(b); expect(b.world.get(e, 'enemy')!.state).toBe('stagger');
    const c = mk('bard', ['bard_rally'], { companions: [{ hero: 'christian', level: 1 }] }); const ca = compActor(c, c.companions[0]); ca.hp = 10; c.playerActor.hp = 10; onFinisher(c); expect(ca.hp).toBeGreaterThan(10); expect(c.playerActor.hp).toBeGreaterThan(10);
    const d = mk('edmund', ['edmund_overtime']); d.playerActor.hp = 10; onRepair(d); expect(d.playerActor.hp).toBeGreaterThan(10);
    const f = mk('stone', ['stone_second_telling']); f.playerActor.hp = 10; onPlayerKill(f, true); expect(f.playerActor.hp).toBeGreaterThan(10);
    expect(circleSecs(mk('natalie', ['natalie_long_circle']))).toBe(9); expect(circleSecs(mk('natalie', []))).toBe(6);
    const g = mk('edmund', []); g.playerActor.hp = 10; onRepair(g); onPlayerKill(g, true); expect(g.playerActor.hp).toBe(10);
  });
});
