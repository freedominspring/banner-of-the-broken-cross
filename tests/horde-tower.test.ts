import { describe, it, expect } from 'vitest';
import { HordeTowerSim } from '../src/game/horde-tower';
import { buildTowerFloor, floorSpecialty, FLOOR_HEIGHT, STAIR, stairHeight, towerPressure, stairCost, stairRound } from '../src/game/horde-tower-map';
import { Sim } from '../src/game/sim';
import { CampaignSim } from '../src/game/campaign-sim';
import { emptyCommand } from '../src/game/types';
import { findObjectiveRoute, currentObjective } from '../src/game/objectives';
import { setDoorOpen } from '../src/game/map';
import { makeDoorInteractables } from '../src/game/interact';
import { buildWorldMesh } from '../src/game/render/world-mesh';
import { spawnCompanions, hitCompanion } from '../src/game/companions';
import { newProfile, exportProfile, importProfile } from '../src/game/meta/save';
import { bankRun } from '../src/game/meta/rewards';
import { INTERMISSION } from '../src/game/data/rounds';
import { HEROES } from '../src/game/data/heroes';

const sim = (seed = 71) => new HordeTowerSim({ hero: 'christian', seed, startValor: 100000 });
function ready(s: HordeTowerSim, round = 12) { s.phase = 'intermission'; s.phaseT = INTERMISSION; s.stats.roundsSurvived = round; }
function atStair(s: HordeTowerSim, to: number) {
  const it = s.interactables.find(i => i.ref === (to > s.floor ? 'up' : 'down'))!;
  Object.assign(s.playerTf, { x: it.x, px: it.x, z: it.z, pz: it.z, y: s.floor * FLOOR_HEIGHT, py: s.floor * FLOOR_HEIGHT });
}
function toward(t: { x: number; z: number }, x: number, z: number, speed: number) {
  const dx = x - t.x, dz = z - t.z, n = Math.hypot(dx, dz);
  return { ...emptyCommand(), moveX: n > .025 ? -dx / n * Math.min(1, n / (speed / 60)) : 0, moveY: n > .025 ? dz / n * Math.min(1, n / (speed / 60)) : 0 };
}
function walkTo(s: HordeTowerSim, x: number, z: number, who: 'both' | 'p1' | 'p2' = 'both') {
  const guest = s.companions.find(c => c.human);
  const party = [s.playerTf, ...(guest ? [s.world.get(guest.e, 'tf')!] : [])];
  const speeds = [HEROES[s.player.hero].speed * s.player.speedMul, guest ? HEROES[guest.hero].speed * (guest.nativeCaster?.speedMul ?? 1) : 1];
  const moving = who === 'p2' ? party.slice(1) : who === 'p1' ? party.slice(0, 1) : party;
  for (let i = 0; i < 1300 && moving.some(t => Math.hypot(t.x - x, t.z - z) > .06); i++) {
    const before = party.map(t => ({ ...t }));
    s.step(1 / 60, who === 'p2' ? emptyCommand() : toward(party[0], x, z, speeds[0]), who === 'p1' || !party[1] ? emptyCommand() : toward(party[1], x, z, speeds[1]));
    party.forEach((t, j) => { expect(Math.hypot(t.x - before[j].x, t.z - before[j].z)).toBeLessThanOrEqual((speeds[j] + (j === 1 ? 3 : 0)) / 60 + 1e-6); expect(Math.abs(t.y - before[j].y)).toBeLessThanOrEqual(STAIR.rise * 1.5); });
  }
  moving.forEach(t => expect(Math.hypot(t.x - x, t.z - z)).toBeLessThanOrEqual(.06));
}
function traverse(s: HordeTowerSim, who: 'both' | 'p1' | 'p2' = 'both') {
  const guest = s.companions.find(c => c.human);
  const crossing = who === 'p2' && guest ? s.stairFor(guest.e)! : s.stair!;
  const side = Math.sign(crossing.to - crossing.from);
  walkTo(s, side * 8, -54, who); walkTo(s, -side * 8, -54, who); walkTo(s, -side * 8, -23.8, who);
}
function climb(s: HordeTowerSim, to: number) {
  ready(s); atStair(s, to); expect(s.beginStair(to)).toBe(true);
  traverse(s);
  expect(s.floor).toBe(to); expect(s.stair).toBeNull();
  const hit = { x: 0, z: 0, hit: false }; s.arena.grid.collide(s.playerTf.x, s.playerTf.z, s.playerActor.radius, hit);
  expect(hit.hit, 'return landing must be clear of its closed stair gate').toBe(false); expect(s.playerTf.y).toBe(to * FLOOR_HEIGHT);
}

describe('nine-floor Horde library', () => {
  it('has 108 rooms, independent purchasable wings, and both stairs except at boundaries', () => {
    const floors = Array.from({ length: 9 }, (_, i) => buildTowerFloor(i - 4, 71));
    expect(floors.reduce((n, a) => n + a.zones!.length, 0)).toBe(108);
    expect(new Set(floors.map(a => a.grid)).size).toBe(9);
    for (const a of floors) {
      expect(a.doors.some(d => d.zones[1] === 'vault')).toBe(true);
      expect(a.doors.some(d => d.zones[1] === 'gallery')).toBe(true);
      expect(a.interactables.filter(i => i.ref === 'cache')).toHaveLength(4);
      expect(a.interactables.filter(i => i.ref === 'rune')).toHaveLength(3);
      expect(a.interactables.some(i => i.ref === 'up')).toBe(a.hordeFloor! < 4);
      expect(a.interactables.some(i => i.ref === 'down')).toBe(a.hordeFloor! > -4);
      expect(a.interactables.some(i => i.ref === 'wave' || i.id === 'wave-bell')).toBe(false);
    }
  });
  it.each([-4, -3, -2, -1, 0, 1, 2, 3, 4])('has reachable prompts at both faces of every closed paid door on floor %i', floor => {
    const arena = buildTowerFloor(floor, 71);
    const prompts = makeDoorInteractables(arena);
    const radius = .42, approach = radius + .06;
    const collision = { x: 0, z: 0, hit: false };
    expect(prompts.length).toBeGreaterThan(8);
    for (const prompt of prompts) {
      const door = arena.doors[Number(prompt.ref)];
      const [x0, z0, x1, z1] = door.rect;
      const faces = [[x0 - approach, prompt.z], [x1 + approach, prompt.z], [prompt.x, z0 - approach], [prompt.x, z1 + approach]];
      for (const zone of door.zones) {
        const zoneId = arena.zones!.findIndex(room => room.id === zone);
        const usable = faces.some(([x, z]) => {
          const cell = arena.grid.cellAt(x, z);
          if (cell < 0 || arena.grid.zone[cell] !== zoneId || Math.hypot(x - prompt.x, z - prompt.z) > prompt.radius) return false;
          arena.grid.collide(x, z, radius, collision);
          return !collision.hit;
        });
        expect(usable, `${door.name} from ${zone}`).toBe(true);
      }
      const center = arena.grid.cellAt(prompt.x, prompt.z);
      expect(arena.grid.navCost[center], `${door.name} remains solid until purchased`).toBe(0);
    }
  });

  it('lets a player unlock the named Pilgrim Supply Room at the closed Banquet Hall gate', () => {
    const s = sim();
    for (const id of ['d_ts', 'd_ch1', 'd_bq']) s.openDoor(s.arena.doors.findIndex(door => door.id === id));
    const gate = s.arena.doors.findIndex(door => door.id === 'gallery-gate');
    const door = s.arena.doors[gate];
    const x = door.rect[0] - s.playerActor.radius - .05;
    const z = (door.rect[1] + door.rect[3]) / 2;
    Object.assign(s.playerTf, { x, px: x, z, pz: z });
    s.step(1 / 60, emptyCommand());
    expect(s.promptText).toContain('Pilgrim Supply Room');
    expect(s.promptCost).toBe(1800);
    expect(s.arena.grid.navCost[s.arena.grid.cellAt(x + 1, z)]).toBe(0);
    const before = s.valor;
    for (let i = 0; i < 60; i++) s.step(1 / 60, { ...emptyCommand(), interactHeld: true });
    expect(door.open).toBe(true);
    expect(before - s.valor).toBe(1800);
    expect(s.zoneOpen(s.zoneIndex('gallery'))).toBe(true);
  });

  it.each([-4, -3, -2, -1, 0, 1, 2, 3, 4])('has collision-clear routes to every landmark on floor %i after buying its doors', floor => {
    const a = buildTowerFloor(floor, 71);
    a.doors.forEach((_, i) => setDoorOpen(a, i, true));
    for (const it of a.interactables.filter(i => i.kind === 'tower')) {
      const result = findObjectiveRoute(a.grid, { x: 0, z: -20 }, it, .45);
      expect(result.length, `${floor}: ${it.id}`).toBeGreaterThan(0);
    }
  });
  it('is symmetric and strictly vertical, with larger double-edged damage and rewards', () => {
    const s = sim(); const initial = s.incomingDamageMultiplier();
    Object.assign(s.playerTf, { x: -60, z: 10 });
    expect(s.incomingDamageMultiplier()).toBe(initial);
    for (let d = 1; d <= 4; d++) {
      expect(towerPressure(d)).toEqual(towerPressure(-d));
      expect(towerPressure(d).damage).toBeGreaterThan(towerPressure(d - 1).damage);
      expect(towerPressure(d).reward).toBeGreaterThan(towerPressure(d - 1).reward);
    }
  });
  it('permits travel in combat after the milestone, but refuses remote or unaffordable unlocks without deleting enemies', () => {
    const s = sim(); atStair(s, 1);
    expect(s.beginStair(1)).toBe(false);
    ready(s); const enemy = s.spawnEnemy('orc_grunt', 0, -10); s.phase = 'combat';
    s.valor = 0;
    expect(s.beginStair(1)).toBe(false); expect(s.unlocked.has(1)).toBe(false);
    s.valor = 99999; Object.assign(s.playerTf, { x: 0, z: 0 }); expect(s.beginStair(1)).toBe(false);
    atStair(s, 1); expect(s.beginStair(1)).toBe(true); expect(s.world.get(enemy, 'actor')!.dead).toBe(false);
    expect(s.stairDenial(4)).toContain('adjacent'); expect(stairRound(4)).toBe(10);
  });
  it('moves up and down real 12-metre stair geometry, returns safely, and never repays a visited gate', () => {
    const s = sim(); ready(s); atStair(s, 1); const valor = s.valor;
    expect(s.beginStair(1)).toBe(true); expect(s.valor).toBe(valor - stairCost(1));
    const t = s.playerTf; expect(t.y).toBe(0);
    walkTo(s, 8, -40);
    expect(t.y).toBeGreaterThan(3); expect(t.y).toBeLessThan(4);
    const countdown = s.phaseT; walkTo(s, 8, -54);
    expect(s.phaseT).toBeLessThan(countdown); expect(buildWorldMesh(s.arena).count).toBeGreaterThan(500);
    walkTo(s, -8, -54); walkTo(s, -8, -23.8);
    expect(s.floor).toBe(1); const bonus = s.bonusXp;
    climb(s, 0); expect(s.bonusXp).toBe(bonus);
    atStair(s, 1); const before = s.valor; expect(s.beginStair(1)).toBe(true); expect(s.valor).toBe(before);
    s.finishStair(true); expect(s.floor).toBe(0);
  });
  it('can reach all eight storeys and preserves floor purchases, claims, health, and loot', () => {
    const s = sim(); const ground = s.arena; s.openDoor(0);
    s.floorState.clears = 1;
    s.playerActor.hp = 43;
    s.onWeaponPickup = () => 'accepted';
    s.spawnPickup('weapon', 3, -20, 0, 'service_pistol');
    const cache = s.interactables.find(i => i.ref === 'cache')!;
    s.towerPrompt(cache)!.run(); const xp = s.bonusXp;
    s.towerPrompt(cache)?.run(); expect(s.bonusXp).toBe(xp);
    for (const f of [1, 2, 3, 4, 3, 2, 1, 0, -1, -2, -3, -4, -3, -2, -1, 0]) climb(s, f);
    expect(s.arena).toBe(ground); expect(s.arena.doors[0].open).toBe(true);
    expect(s.floorState.claimed.has(cache.id)).toBe(true); expect(s.playerActor.hp).toBeGreaterThan(43); expect(s.playerActor.hp).toBeLessThan(s.playerActor.maxHp);
    expect(s.world.query('pickup')).toHaveLength(1); expect(s.pack.length).toBeGreaterThan(0);
  }, 20000);
  it.each(['melee', 'gun', 'magic', 'other'] as const)('scales %s outgoing damage and player incoming damage by exactly the displayed amount', source => {
    const s = sim(); s.round = 2; s.floorState.trait = 0;
    const hit = () => { const e = s.spawnEnemy('orc_grunt', 0, -10); s.world.get(e, 'actor')!.hp = s.world.get(e, 'actor')!.maxHp = 10000; const before = s.world.get(e, 'actor')!.hp; s.damageEnemy(e, 10, { source, noValor: true }); return before - s.world.get(e, 'actor')!.hp; };
    const ground = hit(); s.floor = 4; s.floors.set(4, s.newState(buildTowerFloor(4, 71)));
    expect(hit()).toBeCloseTo(ground * 4.5);
    s.player.iframes = 0; s.player.state = 'free'; const before = s.playerActor.hp;
    s.hitPlayer(null, 10, { fromX: 0, fromZ: -10, unblockable: true });
    expect(before - s.playerActor.hp).toBeCloseTo(45);
  });
  it('lets each co-op player reach the higher danger independently', () => {
    const s = sim(); spawnCompanions(s, [{ hero: 'natalie', level: 1, human: true }]); const c = s.companions[0];
    ready(s); s.phaseT = 10000; atStair(s, 1); expect(s.beginStair(1)).toBe(true);
    traverse(s, 'p1');
    expect(s.stair).toBeNull(); expect(s.entityFloor(c.e)).toBe(0);
    Object.assign(s.world.get(c.e, 'tf')!, { x: 8, px: 8, z: STAIR.landing, pz: STAIR.landing });
    expect(s.beginStair(1, false, c.e)).toBe(true);
    traverse(s, 'p2');
    expect(s.floor).toBe(1); expect(s.entityFloor(c.e)).toBe(1);
    c.invulnT = c.dodgeT = 0; const a = s.world.get(c.e, 'actor')!, hp = a.hp;
    hitCompanion(s, c, 10, 0, -10); expect(hp - a.hp).toBeCloseTo(15);
  });
  it('grants rune and vault rewards once, with a guaranteed Rare minimum', () => {
    const s = sim(); const vault = s.interactables.find(i => i.ref === 'sealed')!;
    s.floorState.clears = 1;
    s.towerPrompt(vault)!.run(); expect(s.pack).toHaveLength(0);
    for (const it of s.interactables.filter(i => i.ref === 'rune')) s.towerPrompt(it)!.run();
    expect(s.floorState.runes.size).toBe(3); s.towerPrompt(vault)!.run();
    expect(['rare', 'epic', 'legendary', 'mythic']).toContain(s.pack[0].rarity);
    const xp = s.bonusXp; expect(s.towerPrompt(vault)).toBeNull(); expect(s.bonusXp).toBe(xp);
  });
  it('seeds contracts/treasure reproducibly, varies seeds and resets only at a milestone', () => {
    const a = sim(71), b = sim(71), c = sim(92);
    expect(a.floorState.contracts).toEqual(b.floorState.contracts);
    expect(a.arena.interactables).toEqual(b.arena.interactables);
    expect(a.arena.interactables).not.toEqual(c.arena.interactables);
    a.floorState.contracts[0].done = true; a.refreshContracts(); expect(a.floorState.contracts[0].done).toBe(true);
    a.stats.roundsSurvived = 3; a.refreshContracts(); expect(a.floorState.cycle).toBe(1); expect(a.floorState.contracts.every(t => !t.done)).toBe(true);
  });
  it('pays a completed contract only once and ignores progress made on other floors', () => {
    const s = sim(); const c = s.floorState.contracts[0]; c.kind = 'kills'; c.target = 1; c.start = 0;
    const enemy = s.spawnEnemy('orc_grunt', 0, -10); s.killEnemy(enemy, 'melee', 'light'); s.step(.01);
    expect(c.done).toBe(true); const xp = s.bonusXp; s.step(.01); expect(s.bonusXp).toBe(xp);
    climb(s, 1); expect(s.floorState.metrics.kills).toBe(0);
  });
  it('banks extra rewards into the same Campaign-compatible hero progression without changing saves', () => {
    const p = newProfile(71), outcome = { hero: 'christian' as const, rounds: 1, kills: 12, extracted: false, difficulty: 'warden', bestCombo: 3, pack: [], salvaged: 0, hordeBonusXp: 1200 };
    const result = bankRun(p, outcome); expect(result.xp).toBeGreaterThan(1200);
    expect(p.heroes.christian.level).toBeGreaterThan(1); expect(p.heroes.christian.attributePoints).toBeGreaterThan(0);
    const restored = importProfile(exportProfile(p)); expect(restored?.heroes.christian.level).toBe(p.heroes.christian.level);
  });
  it('requires fighting on each floor before taking treasure, with no instant new-run farming', () => {
    const s = sim(), cache = s.interactables.find(i => i.ref === 'cache')!;
    s.towerPrompt(cache)!.run(); expect(s.pack).toHaveLength(0); expect(s.bonusXp).toBe(0);
    s.round = 1; s.endRound(); s.towerPrompt(cache)!.run(); expect(s.pack).toHaveLength(1);
    climb(s, 1); expect(s.floorState.clears).toBe(0);
    const upper = s.interactables.find(i => i.ref === 'cache')!; const n = s.pack.length;
    s.towerPrompt(upper)!.run(); expect(s.pack).toHaveLength(n);
  });
  it('accepts the real held-interact command for a purchased stair without client shortcuts', () => {
    const s = sim(); ready(s); atStair(s, 1); const cmd = { ...emptyCommand(), interactHeld: true };
    for (let i = 0; i < 60 && !s.stair; i++) s.step(1 / 60, cmd);
    expect(s.stair?.to).toBe(1);
  });
  it('does not add tower content, multipliers, or contracts to Campaign or practice', () => {
    const campaign = new CampaignSim({ hero: 'bard' }), practice = new Sim({ hero: 'christian' });
    for (const s of [campaign, practice]) { expect(s.arena.hordeFloor).toBeUndefined(); expect(s.incomingDamageMultiplier()).toBe(1); expect(s.outgoingDamageMultiplier()).toBe(1); }
    expect(campaign.arena.campaignCell).toBe('tavern');
    expect(currentObjective(campaign)).not.toBeNull(); expect(currentObjective(sim())).toBeNull();
  });
  it('starts round one with no interaction after the original six-second countdown', () => {
    const s = sim();
    expect(s.phaseT).toBe(new Sim({ hero: 'christian' }).phaseT); expect(s.phaseT).toBe(6);
    for (let i = 0; i < 359; i++) s.step(1 / 60, emptyCommand());
    expect(s.phase).toBe('intermission'); expect(s.round).toBe(0);
    for (let i = 0; i < 2; i++) s.step(1 / 60, emptyCommand());
    expect(s.phase).toBe('combat'); expect(s.round).toBe(1);
  });
  it.each([-4, -3, -2, -1, 0, 1, 2, 3, 4])('automatically advances successive rounds on floor %i without doors, contracts, treasure or bell interaction', floor => {
    const s = sim(); s.floor = floor; s.floors.set(floor, s.newState(buildTowerFloor(floor, 71))); s.useArena(s.floorState.arena);
    s.stepDirector(6);
    for (let round = 1; round <= 4; round++) {
      expect(s.phase).toBe('combat'); expect(s.round).toBe(round);
      // The director observes a completed wave; no optional task was performed.
      s.spawned = s.toSpawn; s.stepDirector(1 / 60);
      expect(s.phase).toBe('intermission'); expect(s.phaseT).toBe(INTERMISSION);
      expect(s.outcome).toBeNull(); expect(s.floorState.claimed.size).toBe(0);
      expect(s.floorState.contracts.every(c => !c.done)).toBe(true);
      s.stepDirector(INTERMISSION - .1); expect(s.phase).toBe('intermission');
      s.stepDirector(.11); expect(s.phase).toBe('combat'); expect(currentObjective(s)).toBeNull();
    }
  });
  it.each([false, true])('starts a round on a flight and keeps it running when the player lands (cancel=%s)', cancel => {
    const s = sim(); ready(s); s.phaseT = 2; atStair(s, 1);
    expect(s.beginStair(1)).toBe(true);
    walkTo(s, 8, -30);
    expect(s.onStairs(s.player.e)).toBe(true);
    const remaining = s.phaseT;
    for (let i = 0; i < Math.ceil(remaining * 60) + 1; i++) s.step(1 / 60);
    expect(s.phase).toBe('combat'); expect(s.round).toBe(1); expect(currentObjective(s)).toBeNull();
    s.spawnTimer = 10000;
    if (cancel) walkTo(s, 8, -23.8); else traverse(s);
    expect(s.floor).toBe(cancel ? 0 : 1); expect(s.phase).toBe('combat'); expect(s.round).toBe(1);
  });
  it('keeps manual countdown skipping optional and refuses to skip during stairs', () => {
    const s = sim(); ready(s); atStair(s, 1); s.beginStair(1); s.skipIntermission();
    expect(s.phaseT).toBe(INTERMISSION); s.finishStair(true);
    s.skipIntermission(); s.step(1 / 60); expect(s.phase).toBe('combat');
  });
  it.each([1, -1])('advances the shared round countdown once per tick throughout the flight (%i)', to => {
    const s = sim(); ready(s); atStair(s, to); const before = s.time, side = Math.sign(to);
    expect(s.beginStair(to)).toBe(true); expect(s.time).toBe(before);
    const step = s.step.bind(s); let elapsed = 0;
    s.step = (...args) => { elapsed += args[0]; step(...args); expect(s.time).toBeCloseTo(before + elapsed, 8); };
    s.step(.1); expect(s.phaseT).toBeCloseTo(INTERMISSION - .1);
    walkTo(s, side * 8, -39); const remaining = s.phaseT, onSteps = s.time;
    for (let i = 0; i < 30; i++) s.step(1 / 60);
    expect(s.time).toBeCloseTo(onSteps + .5); expect(s.phaseT).toBeCloseTo(remaining - .5); expect(s.phase).toBe('intermission');
    traverse(s); expect(s.floor).toBe(to); expect(s.phaseT).toBeCloseTo(INTERMISSION - elapsed);
    s.step(.1); expect(s.phaseT).toBeCloseTo(INTERMISSION - elapsed);
    const landed = s.time; s.step(0); expect(s.time).toBe(landed);
    s.phase = 'over'; step(.1); expect(s.time).toBe(landed);
  });
  it('opening a gate never moves anyone or automatically arrives; finishing remotely is refused', () => {
    const s = sim(); ready(s); atStair(s, 1); const before = { ...s.playerTf };
    s.beginStair(1); expect(s.playerTf).toEqual(before);
    s.finishStair(); expect(s.floor).toBe(0); expect(s.stair).not.toBeNull();
    s.step(.25); expect(s.phaseT).toBeCloseTo(INTERMISSION - .25); expect(s.playerTf).toEqual({ ...before, vx: 0, vz: 0, vy: 0 });
    s.finishStair(true); expect(s.playerTf.x).toBe(before.x); expect(s.playerTf.z).toBe(before.z);
  });
  it.each([1, -1])('can reverse on either flight and the turn, then return through the same landing (%i)', to => {
    const s = sim(); ready(s); atStair(s, to); s.beginStair(to); const side = Math.sign(to);
    s.phaseT = 10000;
    walkTo(s, side * 8, -39); walkTo(s, side * 8, -30); walkTo(s, side * 8, -54);
    walkTo(s, 0, -54); walkTo(s, side * 8, -54); walkTo(s, -side * 8, -54);
    walkTo(s, -side * 8, -35); walkTo(s, -side * 8, -54); walkTo(s, side * 8, -54); walkTo(s, side * 8, -23.8);
    expect(s.floor).toBe(0); expect(s.stair).toBeNull(); expect(s.playerTf.y).toBe(0);
  });
  it('never crosses the stair rail or shortcuts across the two flights', () => {
    const s = sim(); ready(s); atStair(s, 1); s.beginStair(1); walkTo(s, 8, -40);
    for (let i = 0; i < 180; i++) s.step(1 / 60, { ...emptyCommand(), moveX: 1 });
    expect(s.playerTf.x).toBeGreaterThanOrEqual(5.42 - .001); expect(s.floor).toBe(0);
    expect(s.playerTf.y).toBe(stairHeight(0, s.playerTf.x, s.playerTf.z));
  });
  it.each([1, -1])('AI companions walk every flight and return without being placed at a landing (%i)', to => {
    const s = sim(); spawnCompanions(s, [{ hero: 'natalie', level: 1 }]); ready(s); atStair(s, to);
    const c = s.companions[0], t = s.world.get(c.e, 'tf')!;
    const step = s.step.bind(s); let maxMove = 0, maxRise = 0;
    s.step = (...args) => { const before = { ...t }; step(...args); maxMove = Math.max(maxMove, Math.hypot(t.x - before.x, t.z - before.z)); maxRise = Math.max(maxRise, Math.abs(t.y - before.y)); };
    const maxFollowStep = HEROES[c.hero].speed * 1.05 * 1.5 / 60;
    s.phaseT = 10000; s.beginStair(to); traverse(s);
    for (let i = 0; i < 1800 && (s.entityFloor(c.e) !== to || s.onStairs(c.e)); i++) s.step(1 / 60);
    expect(s.floor, JSON.stringify({ companion: t, player: s.playerTf, travel: s.stair })).toBe(to); expect(s.stair).toBeNull(); expect(t.y).toBe(to * 12);
    expect(maxMove).toBeLessThanOrEqual(maxFollowStep + 1e-6); expect(maxRise).toBeLessThan(STAIR.rise * 1.5);
    // Begin from the real return landing rather than relocating either actor.
    ready(s); s.phaseT = 10000; expect(s.beginStair(0)).toBe(true); traverse(s);
    for (let i = 0; i < 1800 && (s.entityFloor(c.e) !== 0 || s.onStairs(c.e)); i++) s.step(1 / 60);
    expect(s.floor).toBe(0); expect(t.y).toBe(0); expect(maxMove).toBeLessThanOrEqual(maxFollowStep + 1e-6);
  });
  it('routes an AI companion around a source-floor obstacle before it joins the stairs', () => {
    const s = sim(); spawnCompanions(s, [{ hero: 'natalie', level: 1 }]); ready(s); atStair(s, 1);
    const c = s.companions[0], t = s.world.get(c.e, 'tf')!, grid = s.arena.grid;
    grid.fill(5, -25, 12, -11, i => { grid.solid[i] = 0; grid.navCost[i] = 1; });
    grid.fill(7, -19, 10, -18, i => { grid.solid[i] = 9; grid.navCost[i] = 0; });
    Object.assign(t, { x: 8, px: 8, z: -14, pz: -14 });
    expect(s.beginStair(1)).toBe(true);
    let detoured = false; const step = s.step.bind(s);
    s.step = (...args) => {
      const before = { ...t }; step(...args);
      expect(Math.hypot(t.x - before.x, t.z - before.z)).toBeLessThanOrEqual(HEROES[c.hero].speed * 1.05 * 1.5 / 60 + 1e-6);
      const hit = { x: 0, z: 0, hit: false }; grid.collide(t.x, t.z, .42, hit);
      expect(Math.hypot(t.x - hit.x, t.z - hit.z), `companion overlaps test obstacle at (${t.x}, ${t.z})`).toBeLessThanOrEqual(.015);
      detoured ||= t.x < 7 || t.x > 10;
    };
    walkTo(s, 8, -43);
    for (let i = 0; i < 600 && !s.onStairs(c.e); i++) s.step(1 / 60);
    expect(detoured).toBe(true); expect(s.onStairs(c.e)).toBe(true); expect(t.y).toBeGreaterThan(0);
  });
  it('P1 can reverse and land while P2 stays on the flight or continues', () => {
    const s = sim(); spawnCompanions(s, [{ hero: 'natalie', level: 1, human: true }]); ready(s); atStair(s, 1);
    s.phaseT = 10000;
    const c = s.companions[0], t = s.world.get(c.e, 'tf')!; Object.assign(t, { x: 8, px: 8, z: -22, pz: -22 });
    s.beginStair(1); walkTo(s, 8, -40, 'both');
    const guestStart = t.z;
    walkTo(s, 8, -23.8, 'p1');
    expect(s.stair).toBeNull(); expect(s.onStairs(c.e)).toBe(true);
    expect(Math.abs(t.z - guestStart)).toBeLessThan(0.9); expect(t.y).toBeGreaterThan(0);
    traverse(s, 'p2'); expect(s.floor).toBe(0); expect(s.entityFloor(c.e)).toBe(1);
    const p2 = { ...t }; s.finishStair(true); s.finishStair(); expect(t).toEqual(p2); expect(s.stair).toBeNull();
    expect(s.beginStair(1, true)).toBe(true);
    traverse(s, 'p1'); expect(s.floor).toBe(1); expect(s.stair).toBeNull();
  });
  it.each([1, -1].flatMap(to => (['p1', 'p2'] as const).map(first => ({ to, first }))))('the round starts when either returning player is still on the flight ($to, $first first)', ({ to, first }) => {
    const s = sim(); spawnCompanions(s, [{ hero: 'natalie', level: 1, human: true }]); ready(s); atStair(s, to);
    s.phaseT = 10000;
    const guest = s.companions[0], side = Math.sign(to), p2 = s.world.get(guest.e, 'tf')!, second = first === 'p1' ? 'p2' : 'p1';
    const firstActor = first === 'p1' ? s.player.e : guest.e, secondActor = first === 'p1' ? guest.e : s.player.e;
    Object.assign(p2, { x: side * 8, px: side * 8, z: -22, pz: -22 });
    const source = s.arena; expect(s.beginStair(to)).toBe(true);
    walkTo(s, side * 8, -54); walkTo(s, -side * 8, -54); walkTo(s, -side * 8, -35);
    // Reverse on the far flight, including the turn, without placing either actor.
    walkTo(s, -side * 8, -54); walkTo(s, side * 8, -54); walkTo(s, side * 8, -39);
    s.phaseT = 1 / 120; const round = s.round;
    walkTo(s, side * 8, -23.8, first);
    const waiting = first === 'p1' ? p2 : s.playerTf, before = { ...waiting };
    s.spawnTimer = 10000;
    for (let i = 0; i < 120; i++) s.step(1 / 60);
    expect(s.onStairs(firstActor)).toBe(false); expect(s.onStairs(secondActor)).toBe(true);
    expect(waiting).toMatchObject({ x: before.x, z: before.z });
    expect(s.phase).toBe('combat'); expect(s.round).toBe(round + 1);
    walkTo(s, side * 8, -23.8, second);
    expect(s.stair).toBeNull(); expect(s.stairFor(guest.e)).toBeNull(); expect(s.floor).toBe(0); expect(s.arena).toBe(source);
    for (const e of [s.player.e, s.companions[0].e]) {
      const t = s.world.get(e, 'tf')!, hit = { x: 0, z: 0, hit: false }; source.grid.collide(t.x, t.z, s.world.get(e, 'actor')!.radius, hit);
      expect.soft(hit.hit, `return gate overlaps actor at (${t.x}, ${t.z}); collision pushes to (${hit.x}, ${hit.z})`).toBe(false); expect(t.y).toBe(0);
    }
    const landed = [s.playerTf, p2].map(t => ({ x: t.x, z: t.z }));
    s.step(1 / 60);
    expect(s.phase).toBe('combat'); expect(s.round).toBe(round + 1);
    [s.playerTf, p2].forEach((t, i) => {
      // Nearby party capsules may separate by up to 3 m/s on the landing.
      expect(Math.hypot(t.x - landed[i].x, t.z - landed[i].z)).toBeLessThanOrEqual(3 / 60 + 1e-6);
    });
  });
  it.each([1, -1])('the purchased return gate stays open for a larger P2 capsule (%i)', to => {
    const s = sim(); spawnCompanions(s, [{ hero: 'natalie', level: 1, human: true }]); ready(s); atStair(s, to);
    const side = Math.sign(to), c = s.companions[0], t = s.world.get(c.e, 'tf')!, actor = s.world.get(c.e, 'actor')!;
    actor.radius = .8; Object.assign(t, { x: side * 8, px: side * 8, z: -22, pz: -22 });
    expect(s.beginStair(to)).toBe(true); walkTo(s, side * 8, -35);
    walkTo(s, side * 8, -23.8, 'p1'); walkTo(s, side * 8, -25.4, 'p2');
    expect(t.z).toBeGreaterThan(-26); expect(t.z - actor.radius).toBeLessThan(-26);
    const before = { ...t }; s.finishStair(true); expect(s.stair).toBeNull(); expect(t).toEqual(before);
    const remaining = s.phaseT;
    s.step(.1); expect(s.stair).toBeNull(); expect(s.phaseT).toBeCloseTo(remaining - .1);
    walkTo(s, side * 8 + 2, -23.8, 'p1');
    walkTo(s, side * 8, -23.8, 'p2');
    expect(s.stair).toBeNull(); expect(s.floor).toBe(0); expect(t.z - actor.radius).toBeGreaterThan(-26);
    const landed = { ...t }; s.step(1 / 60); expect(t.x).toBe(landed.x); expect(t.z).toBe(landed.z);
  });
  it.each([1, -1])('a following AI companion returns through the open gate independently (%i)', to => {
    const s = sim(); spawnCompanions(s, [{ hero: 'natalie', level: 1 }]); ready(s); atStair(s, to);
    const c = s.companions[0], source = s.arena, side = Math.sign(to), t = s.world.get(c.e, 'tf')!, step = s.step.bind(s);
    s.step = (...args) => {
      const before = { ...t }; step(...args);
      expect(Math.hypot(t.x - before.x, t.z - before.z)).toBeLessThanOrEqual(HEROES[c.hero].speed * 1.05 * 1.5 * args[0] + 1e-6);
      expect(Math.abs(t.y - before.y)).toBeLessThanOrEqual(STAIR.rise * 1.5);
    };
    expect(s.beginStair(to)).toBe(true); walkTo(s, side * 8, -40);
    const remaining = s.phaseT; walkTo(s, side * 8, -23.8);
    for (let i = 0; i < 1800 && s.onStairs(c.e); i++) s.step(1 / 60);
    expect(s.stair).toBeNull(); expect(s.floor).toBe(0); expect(s.arena).toBe(source); expect(s.phaseT).toBeLessThan(remaining);
    for (const e of [s.player.e, s.companions[0].e]) {
      const tf = s.world.get(e, 'tf')!, hit = { x: 0, z: 0, hit: false }; source.grid.collide(tf.x, tf.z, s.world.get(e, 'actor')!.radius, hit);
      expect(hit.hit).toBe(false); expect(tf.y).toBe(0);
    }
    const landed = { ...s.playerTf }; s.step(1 / 60); expect(s.playerTf.x).toBe(landed.x); expect(s.playerTf.z).toBe(landed.z);
  });
  it.each(['remote', 'downed', 'ready'] as const)('a pending co-op stair hold cannot outrun the automatic round deadline (P2 %s)', partner => {
    const s = sim(); spawnCompanions(s, [{ hero: 'natalie', level: 1, human: true }]); ready(s); atStair(s, 1);
    const c = s.companions[0], t = s.world.get(c.e, 'tf')!;
    if (partner !== 'remote') Object.assign(t, { x: 8, px: 8, z: -22, pz: -22 });
    if (partner === 'downed') c.state = 'downed';
    s.phaseT = .1; const valor = s.valor, source = s.arena;
    for (let i = 0; i < 12; i++) s.step(1 / 60, { ...emptyCommand(), interactHeld: true });
    expect(s.phase).toBe('combat'); expect(s.round).toBe(1); expect(s.stair).toBeNull(); expect(s.floor).toBe(0);
    expect(s.arena).toBe(source); expect(s.valor).toBe(valor); expect(s.unlocked.has(1)).toBe(false);
    const enemy = s.spawnEnemy('orc_grunt', 0, -10);
    expect(s.beginStair(1)).toBe(true); expect(s.world.get(enemy, 'actor')!.dead).toBe(false);
  });
  it('the countdown still starts a round if a purchased gate is never entered', () => {
    const s = sim(); ready(s); atStair(s, 1); s.phaseT = .1; s.beginStair(1);
    for (let i = 0; i < 7; i++) s.step(1 / 60);
    expect(s.stair?.entered).toBe(false); expect(s.floor).toBe(0); expect(s.phase).toBe('combat'); expect(s.round).toBe(1);
  });
  it('preserves floor-specific catalogue, trap cooldowns, secrets, barricades and rune claims', () => {
    const s = sim(); ready(s); s.floorState.clears = 1;
    s.catalogue.desk = 'catalogue_2'; s.catalogue.uses = 7; s.trapCd.chains = 90; s.recordCd.table = 20; s.secret.phase = 'trail'; s.secret.slip = 4;
    s.setBarricade(0, 2); const rune = s.interactables.find(i => i.ref === 'rune')!; s.towerPrompt(rune)!.run();
    climb(s, 1); expect(s.catalogue.desk).toBe('catalogue_1'); expect(s.catalogue.uses).toBe(0); expect(s.trapCd.chains).toBeUndefined(); expect(s.secret.phase).toBe('idle');
    s.catalogue.uses = 2; s.trapCd.chains = 40; climb(s, 0);
    expect(s.catalogue.desk).toBe('catalogue_2'); expect(s.catalogue.uses).toBe(7); expect(s.trapCd.chains).toBe(90); expect(s.recordCd.table).toBe(20);
    expect(s.secret.phase).toBe('trail'); expect(s.secret.slip).toBe(4); expect(s.arena.thresholds[0].segments).toBe(2); expect(s.floorState.runes.has(rune.id)).toBe(true);
    climb(s, 1); expect(s.catalogue.uses).toBe(2); expect(s.trapCd.chains).toBe(40);
  });
  it.each([-4, 4])('retains closed-door collision and global elevation on floor %i', floor => {
    const s = sim(); ready(s); s.floor = floor; s.floors.set(floor, s.newState(buildTowerFloor(floor, 71))); s.useArena(s.floorState.arena);
    const d = s.arena.doors.find(d => d.zones[0] === 'bw' && d.zones[1] === 'pl')!;
    Object.assign(s.playerTf, { x: d.rect[0] - 1, z: (d.rect[1] + d.rect[3]) / 2, y: floor * 12, py: floor * 12 });
    for (let i = 0; i < 90; i++) s.step(1 / 60, { ...emptyCommand(), moveX: -1 });
    expect(s.playerTf.x).toBeLessThan(d.rect[0]); expect(s.playerTf.y).toBe(floor * 12);
    s.openDoor(s.arena.doors.indexOf(d));
    for (let i = 0; i < 90; i++) s.step(1 / 60, { ...emptyCommand(), moveX: -1 });
    expect(s.playerTf.x).toBeGreaterThan(d.rect[2]); expect(s.playerTf.y).toBe(floor * 12);
  });
  it.each([-4, 4])('spawns enemies and pickups on the visible floor and retains projectile collisions (%i)', floor => {
    const s = sim(); ready(s); s.floor = floor; s.floors.set(floor, s.newState(buildTowerFloor(floor, 71))); s.useArena(s.floorState.arena);
    Object.assign(s.playerTf, { x: 0, z: -20, y: floor * 12, py: floor * 12 });
    const enemy = s.spawnEnemy('orc_grunt', 0, -12); s.spawnPickup('health', 4, -20, 10);
    expect(s.world.get(enemy, 'tf')!.y).toBe(floor * 12); expect(s.world.get(s.world.query('pickup')[0], 'tf')!.y).toBeCloseTo(floor * 12 + .4);
    const hp = s.world.get(enemy, 'actor')!.hp, e = s.world.create();
    s.world.add(e, 'tf', { x: 0, px: 0, y: floor * 12 + 1, py: floor * 12 + 1, z: -12.5, pz: -12.5, yaw: 0, vx: 0, vy: 0, vz: 20 });
    s.world.add(e, 'proj', { kind: 'bolt', team: 0, dmg: 1, radius: .3, life: 2, hitList: [], pierce: 0, homing: -1, turn: 0, reflectable: false, absorbable: false, owner: s.player.e, gravity: 0, knock: 0, stun: 0, dispel: false, eatsProjectiles: false, color: [1, 1, 1] });
    s.step(1 / 60);
    expect(s.world.get(enemy, 'actor')!.hp).toBeLessThan(hp); expect(s.world.get(enemy, 'tf')!.y).toBe(floor * 12);
    const hit = s.events.find(e => e.t === 'hit'); expect(hit && 'y' in hit ? hit.y : undefined).toBeCloseTo(floor * 12 + 1);
  });
  it('each floor sells distinct permanent specialty equipment only after its clear and room unlock', () => {
    const s = sim(), names = new Set<string>(); ready(s);
    for (const floor of [0, 1, 2, 3, 4, 3, 2, 1, 0, -1, -2, -3, -4]) {
      if (floor !== s.floor) climb(s, floor);
      const specialty = floorSpecialty(floor), stock = s.interactables.find(i => i.ref === 'stock')!;
      if (names.has(specialty.stock)) { expect(s.towerPrompt(stock)).toBeNull(); continue; }
      names.add(specialty.stock); const n = s.pack.length;
      s.towerPrompt(stock)!.run(); expect(s.pack.length).toBe(n);
      s.floorState.clears = 1; s.towerPrompt(stock)!.run(); expect(s.pack.length).toBe(n);
      s.openDoor(s.arena.doors.findIndex(d => d.id === 'gallery-gate'));
      s.towerPrompt(stock)!.run(); const item = s.pack.at(-1)!;
      expect(item.name).toBe(specialty.stock); expect(item.slot).toBe(specialty.slot); expect(item.affixes.some(a => a.id === specialty.affix)).toBe(true);
      expect(s.towerPrompt(stock)).toBeNull();
    }
    expect(names.size).toBe(9);
  });
});
