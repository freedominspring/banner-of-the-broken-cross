// §7 AI companions (v0.9): spawn, fight, orders, down & revive, bleed-out, reward balance, Duo Strikes, hub plumbing.
import { describe, it, expect } from 'vitest';
import { Sim } from '../src/game/sim';
import { emptyCommand, type PlayerCommand } from '../src/game/types';
import { compActor, compTf, hitCompanion, orderCompanions, noteDuoHit, rewardMul, enemyCountMul, companionSlots, COMPANION_ORDERS, DOWN_TIME, enemyTarget, joinCoopCompanion, removeCompanion } from '../src/game/companions';
import { companionSlices } from '../src/game/ui/radial';
import { newProfile } from '../src/game/meta/save';
import { companionSpecs, simOptionsFor } from '../src/game/meta/loadout';
import { bankRun } from '../src/game/meta/rewards';
import { HEROES, type HeroId } from '../src/game/data/heroes';
import type { SimOptions } from '../src/game/sim';

const DT = 1 / 60;
const run = (sim: Sim, secs: number, c: Partial<PlayerCommand> = {}) => { for (let i = 0; i < secs * 60; i++) { sim.step(DT, { ...emptyCommand(), ...c }); sim.drain(); } };
const withCompanion = (hero: HeroId = 'christian', comp: HeroId = 'natalie', extra: Partial<SimOptions> = {}) => new Sim({ hero, seed: 21, godMode: true, companions: [{ hero: comp, level: 1 }], ...extra });
function clearField(sim: Sim) { sim.skipIntermission(); sim.step(DT, emptyCommand()); for (const e of sim.aliveEnemies()) sim.world.destroy(e); sim.world.flush(); sim.spawned = sim.toSpawn = 999; }

describe('companions: spawn and scale', () => {
  it('solo runs have none, and enemies always go for the player', () => {
    const s = new Sim({ hero: 'christian', seed: 3 }); expect(s.companions.length).toBe(0);
    s.skipIntermission(); run(s, 3); for (const e of s.aliveEnemies()) expect(enemyTarget(s, e, s.world.get(e, 'tf')!, DT)).toBe(-1);
  });
  it('a companion spawns beside the player; HP grows with Mastery and gear; the played hero is skipped', () => {
    const s = new Sim({ hero: 'christian', seed: 3, companions: [{ hero: 'natalie', level: 11, hpMul: 1.1 }, { hero: 'christian', level: 5 }] });
    expect(s.companions.map(c => c.hero)).toEqual(['natalie']);
    expect(compActor(s, s.companions[0]).maxHp).toBe(Math.round(HEROES.natalie.hp * 1.2 * 1.1));
    const t = compTf(s, s.companions[0]); expect(Math.hypot(t.x - s.playerTf.x, t.z - s.playerTf.z)).toBeLessThan(3);
  });
});

describe('split-screen companion slot replacement', () => {
  it.each([0, 1, 2])('joining and reconnecting with %i AI companions never grows the party', count => {
    const specs = [{ hero: 'natalie' as const, level: 3 }, { hero: 'wayward' as const, level: 4 }].slice(0, count);
    const s = new Sim({ hero: 'christian', seed: 3, companions: specs });
    const untouched = s.companions[1];
    const oldEntity = s.companions[0]?.e;
    let slot: number | undefined;
    for (let i = 0; i < 20; i++) {
      const c = joinCoopCompanion(s, { hero: i % 2 ? 'christian' : 'bard', level: 5 }, slot)!;
      slot ??= c.slot;
      expect(c.slot).toBe(slot);
      expect(s.companions.length).toBe(Math.max(1, count));
      expect(s.companions.filter(c => c.human)).toEqual([c]);
      expect(s.companions.map(c => c.slot)).toEqual(count === 2 ? [0, 1] : [0]);
      expect(s.world.query('actor').filter(e => s.world.get(e, 'actor')!.team === 0).length).toBe(1 + Math.max(1, count));
      if (untouched) expect(s.companions[1]).toBe(untouched);
      c.human = false; // Controller disconnected: this same body returns to AI.
    }
    if (oldEntity !== undefined) expect(s.world.get(oldEntity, 'actor')).toBeUndefined();
  });
  it('a second join while P2 is already attached cannot spawn another human or replace an AI', () => {
    const s = withCompanion(); const c = joinCoopCompanion(s, { hero: 'bard', level: 1 })!;
    expect(joinCoopCompanion(s, { hero: 'wayward', level: 1 })).toBeNull();
    expect(s.companions).toEqual([c]);
  });
  it('reuses the reserved second slot without disturbing slot-indexed targeting', () => {
    const s = withCompanion('christian', 'natalie', { companions: [{ hero: 'natalie', level: 2 }, { hero: 'wayward', level: 2 }] });
    const first = s.companions[0]; compActor(s, first).hp = 17;
    const second = joinCoopCompanion(s, { hero: 'bard', level: 4 }, 1)!;
    expect(second.slot).toBe(1); expect(s.companions[1]).toBe(second);
    expect(s.companions[0]).toBe(first); expect(compActor(s, first).hp).toBe(17);
    second.human = false;
    expect(joinCoopCompanion(s, { hero: 'edmund', level: 5 }, 1)?.slot).toBe(1);
    expect(s.companions[0]).toBe(first);
  });
  it('preserves position, health fraction and cooldowns rather than granting free heals', () => {
    const s = withCompanion(); const old = s.companions[0]; const a = compActor(s, old);
    a.hp = a.maxHp * .25; Object.assign(compTf(s, old), { x: 7, px: 7, y: 3, py: 3, z: 8, pz: 8 });
    old.abilityCd = 11; old.magicCd = 9; old.ultCd = 31;
    const c = joinCoopCompanion(s, { hero: 'bard', level: 10 })!;
    expect(c.hero).toBe('bard'); expect(c.level).toBe(10);
    expect(compActor(s, c).maxHp).toBe(Math.round(HEROES.bard.hp * 1.18));
    expect(compActor(s, c).hp / compActor(s, c).maxHp).toBeCloseTo(.25);
    expect(compTf(s, c)).toMatchObject({ x: 7, px: 7, y: 3, py: 3, z: 8, pz: 8 });
    expect([c.abilityCd, c.magicCd, c.ultCd]).toEqual([11, 9, 31]);
  });
  it.each(['downed', 'out'] as const)('cannot revive a %s companion by reconnecting', state => {
    const s = withCompanion(); const old = s.companions[0]; old.state = state; old.downT = 12;
    compActor(s, old).hp = 0; compActor(s, old).dead = state === 'out';
    const c = joinCoopCompanion(s, { hero: 'bard', level: 1 })!;
    expect(c.state).toBe(state); expect(c.downT).toBe(12); expect(compActor(s, c).hp).toBe(0);
    expect(compActor(s, c).dead).toBe(state === 'out');
  });
  it('still permits a lone campaign P2 and removal on disconnect', () => {
    const s = new Sim({ hero: 'bard', seed: 5 });
    const c = joinCoopCompanion(s, { hero: 'christian', level: 1 })!;
    removeCompanion(s, c.slot); s.world.flush(); expect(s.companions).toEqual([]);
    expect(joinCoopCompanion(s, { hero: 'natalie', level: 2 }, c.slot)?.slot).toBe(c.slot);
    expect(s.companions.length).toBe(1);
  });
});

describe('companions: fighting', () => {
  it('a companion engages and damages enemies near the player on its own', () => {
    const s = withCompanion(); clearField(s); const pt = s.playerTf;
    const e = s.spawnEnemy('orc_grunt', pt.x + 3, pt.z + 3); const a = s.world.get(e, 'actor')!; s.world.get(e, 'enemy')!.state = 'chase'; const hp0 = a.hp;
    run(s, 4); expect(a.hp < hp0 || a.dead).toBe(true);
  });
  it('enemies can target and hurt a companion that is closer than the player', () => {
    const s = withCompanion('christian', 'edmund', { godMode: false }); clearField(s); const c = s.companions[0]; const ct = compTf(s, c);
    ct.x = s.playerTf.x + 8; ct.z = s.playerTf.z; orderCompanions(s, 'hold');
    const e = s.spawnEnemy('orc_grunt', ct.x + 1.5, ct.z); s.world.get(e, 'enemy')!.state = 'chase';
    let targeted = false; for (let i = 0; i < 600; i++) { s.step(DT, emptyCommand()); s.drain(); targeted ||= s.world.get(e, 'enemy')!.tgt === 0; }
    expect(targeted).toBe(true);
  });
  it('a human companion accepts its own movement and attack command stream', () => {
    const s = new Sim({ hero: 'christian', seed: 22, godMode: true, companions: [{ hero: 'natalie', level: 3, human: true }] }); clearField(s); const c = s.companions[0];
    const ct = compTf(s, c); const e = s.spawnEnemy('orc_grunt', ct.x, ct.z + 1.5); s.world.get(e, 'enemy')!.state = 'chase'; const hp0 = s.world.get(e, 'actor')!.hp;
    s.step(DT, emptyCommand(), { ...emptyCommand(), camYaw: 0, light: true }); s.drain();
    expect(s.world.get(e, 'actor')!.hp).toBe(hp0); // Damage cannot precede the modeled strike.
    for (let i = 0; i < 20; i++) { s.step(DT, emptyCommand(), emptyCommand()); s.drain(); }
    expect(s.world.get(e, 'actor')!.hp).toBeLessThan(hp0);
    const z0 = ct.z; for (let i = 0; i < 30; i++) { s.step(DT, emptyCommand(), { ...emptyCommand(), camYaw: 0, moveY: 1 }); s.drain(); }
    expect(ct.z).toBeGreaterThan(z0);
  });
});

describe('companions: orders', () => {
  it('offers exactly five campaign commands and two additional tower commands in Horde', () => {
    const common = [
      { id: 'follow', label: 'Follow', enabled: true },
      { id: 'hold', label: 'Hold Position', enabled: true },
      { id: 'focus', label: 'Focus Target', enabled: true },
      { id: 'barricade', label: 'Defend Barricade', enabled: true },
      { id: 'regroup', label: 'Regroup', enabled: true },
    ];
    expect(companionSlices('campaign')).toEqual(common);
    expect(companionSlices('horde')).toEqual([...common,
      { id: 'explore', label: 'Explore', enabled: true },
      { id: 'doors', label: 'Toggle Door Buying', enabled: true },
    ]);
    expect(COMPANION_ORDERS.map(order => order.id)).toEqual(['follow','hold','focus','barricade','regroup','explore','doors']);
  });
  it('Hold Position keeps the companion put while the player walks off; Regroup brings them back', () => {
    const s = withCompanion(); clearField(s); const c = s.companions[0]; const ct = compTf(s, c);
    s.step(DT, { ...emptyCommand(), companionOrder: 'hold' }); const hx = c.holdX, hz = c.holdZ; expect(c.order).toBe('hold');
    run(s, 3, { moveY: 1, camYaw: 0 }); expect(Math.hypot(ct.x - hx, ct.z - hz)).toBeLessThan(2);
    s.step(DT, { ...emptyCommand(), companionOrder: 'regroup' }); run(s, 4);
    expect(Math.hypot(ct.x - s.playerTf.x, ct.z - s.playerTf.z)).toBeLessThan(4.5); expect(c.order).toBe('follow');
  });
  it('Focus Target sends them at the pinged enemy; Defend Barricade picks the nearest window', () => {
    const s = withCompanion(); clearField(s); const pt = s.playerTf;
    const far = s.spawnEnemy('orc_archer', pt.x + 6, pt.z); s.spawnEnemy('orc_grunt', pt.x - 2, pt.z);
    s.player.pingE = far; orderCompanions(s, 'focus'); expect(s.companions[0].focusE).toBe(far);
    orderCompanions(s, 'barricade'); expect(s.companions[0].barricade).toBeGreaterThanOrEqual(0);
  });
});

describe('companions: down, revive, bleed out', () => {
  it('0 HP downs them; holding Interact beside them for 3 s revives at 50%', () => {
    const s = withCompanion('christian', 'natalie', { godMode: false }); clearField(s); const c = s.companions[0];
    hitCompanion(s, c, 9999, 0, 0); expect(c.state).toBe('downed'); expect(c.downT).toBe(DOWN_TIME);
    const ct = compTf(s, c); const pt = s.playerTf; pt.x = pt.px = ct.x + 0.8; pt.z = pt.pz = ct.z;
    run(s, 0.5, { interactHeld: true }); expect(s.promptText).toMatch(/Revive Natalie/);
    run(s, 3, { interactHeld: true }); expect(c.state).toBe('active'); expect(compActor(s, c).hp).toBeCloseTo(compActor(s, c).maxHp * 0.5, 0);
  });
  it('a bleed-out returns next round at 50%', () => {
    const s = withCompanion('christian', 'natalie', { godMode: false }); clearField(s); const c = s.companions[0];
    hitCompanion(s, c, 9999, 0, 0); s.playerTf.x += 10; run(s, DOWN_TIME + 1); expect(c.state).toBe('out');
    s.startRound(); expect(c.state).toBe('active'); expect(compActor(s, c).hp).toBeCloseTo(compActor(s, c).maxHp * 0.5, 0);
  });
  it("Natalie's rally revives downed companions instantly", () => {
    const s = new Sim({ hero: 'natalie', seed: 4, companions: [{ hero: 'christian', level: 1 }] }); clearField(s); const c = s.companions[0];
    hitCompanion(s, c, 9999, 0, 0); s.player.tier = 3; s.player.meter = 450; s.step(DT, { ...emptyCommand(), ultimate: true }); expect(c.state).toBe('active');
  });
});

describe('companions: reward balance (§7 [TUNING])', () => {
  it('−10% XP/Silver per companion; Lone Vigil +25% once a slot is open; +10% enemies each', () => {
    expect(rewardMul(1, 1)).toBeCloseTo(0.9); expect(rewardMul(2, 2)).toBeCloseTo(0.8); expect(rewardMul(0, 1)).toBe(1.25); expect(rewardMul(0, 0)).toBe(1);
    expect(enemyCountMul(2)).toBeCloseTo(1.2);
    const solo = new Sim({ hero: 'christian', seed: 9 }); solo.skipIntermission(); solo.step(DT, emptyCommand());
    const duo = new Sim({ hero: 'christian', seed: 9, companions: [{ hero: 'natalie', level: 1 }, { hero: 'wayward', level: 1 }] }); duo.skipIntermission(); duo.step(DT, emptyCommand());
    expect(duo.toSpawn).toBe(Math.round(solo.toSpawn * 1.2));
  });
  it('banking: companions cut rewards and earn 50% Mastery XP', () => {
    const run = { hero: 'christian' as const, rounds: 8, kills: 200, extracted: false, difficulty: 'warden', bestCombo: 10, pack: [], salvaged: 0, now: 1 };
    const a = newProfile(1); a.rank = 3; a.stats.bestRound = 99; const ba = bankRun(a, run);
    const b = newProfile(1); b.rank = 3; b.stats.bestRound = 99; const bb = bankRun(b, { ...run, companions: ['natalie'] });
    expect(bb.xp / ba.xp).toBeCloseTo(0.9 / 1.25, 2); expect(b.heroes.natalie.xp + b.heroes.natalie.level * 1000).toBeGreaterThan(1000);
  });
});

describe('companions: hub plumbing', () => {
  it('slots open at Rank 2 and 12; the played hero and locked heroes are skipped', () => {
    expect([1, 2, 11, 12].map(companionSlots)).toEqual([0, 1, 1, 2]);
    const p = newProfile(1); p.companions = ['natalie', 'wayward']; expect(companionSpecs(p, 'christian')).toEqual([]);
    p.rank = 2; expect(companionSpecs(p, 'christian').map(c => c.hero)).toEqual(['natalie']);
    p.rank = 12; expect(companionSpecs(p, 'natalie').map(c => c.hero)).toEqual(['wayward']);
    p.companions = ['edmund']; expect(companionSpecs(p, 'christian')).toEqual([]); // not recruited
    expect(simOptionsFor({ ...p, rank: 12 }, 'christian').duoStrikes).toBe(true);
  });
});

describe('Duo Strikes', () => {
  it('player + companion on the same staggered target within 1 s fires the pair strike (Christian + Natalie: Raise Their Lights)', () => {
    const s = withCompanion('christian', 'natalie', { duoStrikes: true }); clearField(s); const pt = s.playerTf;
    const e = s.spawnEnemy('orc_grunt', pt.x + 2, pt.z); const other = s.spawnEnemy('orc_grunt', pt.x - 5, pt.z);
    noteDuoHit(s, e, -1); s.time += 0.5; noteDuoHit(s, e, 0);
    const ev = s.drain(); expect(ev.some(x => x.t === 'message' && x.text === 'Duo Strike: Raise Their Lights')).toBe(true);
    expect(s.world.get(other, 'enemy')!.lostTarget).toBeGreaterThan(5); expect(s.stats.duoStrikes).toBe(1);
  });
  it('no strike without the Rank 12 unlock, outside the window, or for a pair the books never paired', () => {
    const a = withCompanion('christian', 'natalie'); clearField(a); const e = a.spawnEnemy('orc_grunt', 0, 0); noteDuoHit(a, e, -1); noteDuoHit(a, e, 0); expect(a.stats.duoStrikes).toBe(0);
    const b = withCompanion('christian', 'natalie', { duoStrikes: true }); clearField(b); const f = b.spawnEnemy('orc_grunt', 0, 0); noteDuoHit(b, f, -1); b.time += 1.5; noteDuoHit(b, f, 0); expect(b.stats.duoStrikes).toBe(0);
    const c = withCompanion('christian', 'wayward', { duoStrikes: true }); clearField(c); const g = c.spawnEnemy('orc_grunt', 0, 0); noteDuoHit(c, g, -1); noteDuoHit(c, g, 0); expect(c.stats.duoStrikes).toBe(0);
  });
});

describe('companions in a real fight (bot-driven)', () => {
  it('over three rounds the companions deal real damage and land kills, and the run stays sane', async () => {
    const { PlaytestBot, SKILLED } = await import('../src/game/bot');
    const s = new Sim({ hero: 'christian', seed: 77, godMode: true, companions: [{ hero: 'natalie', level: 5 }, { hero: 'wayward', level: 5 }], duoStrikes: true });
    const bot = new PlaytestBot(SKILLED); s.skipIntermission();
    for (let i = 0; i < 60 * 240 && s.round < 4; i++) { s.step(DT, bot.command(s, DT)); s.drain(); }
    expect(s.round).toBeGreaterThanOrEqual(3);
    // Damage now counts landed HP rather than attack overkill.
    expect(s.stats.companionDamage).toBeGreaterThan(200);
    expect(s.stats.companionDamage).toBeLessThanOrEqual(s.stats.damageDealt);
    expect(s.stats.companionKills).toBeGreaterThan(5);
    for (const c of s.companions) { const t = compTf(s, c); expect(Number.isFinite(t.x) && Number.isFinite(t.z)).toBe(true); }
  }, 120000);
});
