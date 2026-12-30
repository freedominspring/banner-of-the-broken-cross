import { describe, expect, it } from 'vitest';
import { stepEnemies } from '../src/game/enemy';
import { hordeEnemyId, hordeEnemyLabel } from '../src/game/horde-kills';
import { HordeLessons, HORDE_LESSONS, lessonOnFloor } from '../src/game/horde-lessons';
import { HORDE_SPECIALISTS, floorSpecialist, type HordeSpecialistId } from '../src/game/horde-specialists';
import { HordeTowerSim } from '../src/game/horde-tower';
import { buildTowerFloor, FLOOR_HEIGHT } from '../src/game/horde-tower-map';
import { hordeInteractionDisplay } from '../src/game/horde-prices';
import { spendResource } from '../src/game/player';

const FLOORS = [-4, -3, -2, -1, 0, 1, 2, 3, 4];

function onFloor(sim: HordeTowerSim, floor: number) {
  sim.floor = floor;
  if (!sim.floors.has(floor)) sim.floors.set(floor, sim.newState(buildTowerFloor(floor, sim.opts.seed)));
  sim.useArena(sim.floorState.arena);
  Object.assign(sim.playerTf, { x: 0, px: 0, y: floor * FLOOR_HEIGHT, py: floor * FLOOR_HEIGHT, z: -16, pz: -16 });
}

function tower(floor = 0, round = 12) {
  const sim = new HordeTowerSim({ hero: 'christian', seed: 310, startRound: round, startValor: 12000 });
  onFloor(sim, floor);
  return sim;
}

function spawn(sim: HordeTowerSim, id: HordeSpecialistId, x = 0, z = -10) {
  return sim.spawnEnemy(HORDE_SPECIALISTS[id].base, x, z, { specialist: id });
}

describe('signature floor director', () => {
  it.each(FLOORS)('queues at most one signature at a time for floor %i', floor => {
    const sim = tower(floor);
    sim.startRound();
    for (let i = 0; i < 24; i++) { sim.spawnFromDirector(); sim.world.flush(); }
    const specialists = sim.aliveEnemies().filter(e => sim.world.get(e, 'enemy')!.hordeSpecialist);
    expect(specialists).toHaveLength(1);
    const id = floorSpecialist(floor)!;
    const en = sim.world.get(specialists[0], 'enemy')!;
    expect(hordeEnemyId(en)).toBe(id);
    expect(hordeEnemyLabel(id)).toBe(HORDE_SPECIALISTS[id].name);
    expect(en.def.id).toBe(HORDE_SPECIALISTS[id].base);
    expect(en.elite).toBe(false);
    const threshold = sim.arena.thresholds[en.threshold];
    expect(['any', en.def.faction]).toContain(threshold.faction);
    expect(sim.events.filter(event => event.t === 'message' && event.text.includes(HORDE_SPECIALISTS[id].counter))).toHaveLength(1);
  });

  it.each([1, 5, 10, 20])('preserves opening or authored wave %i', round => {
    const sim = tower(-3, round);
    sim.startRound();
    for (let i = 0; i < 12; i++) { sim.spawnFromDirector(i < 8 ? undefined : null); sim.world.flush(); }
    const roster = sim.aliveEnemies().map(e => sim.world.get(e, 'enemy')!);
    expect(roster.some(en => en.hordeSpecialist)).toBe(false);
    if (round === 5) expect(roster.every(en => en.def.id === 'gray_hound')).toBe(true);
    if (round % 10 === 0) expect(roster.some(en => en.def.id === 'masked_eight')).toBe(true);
  });

  it('a precision shot cancels a dangerous windup and releases its lane', () => {
    const sim = tower(-1);
    const e = spawn(sim, 'keystone_breaker');
    const en = sim.world.get(e, 'enemy')!;
    en.state = 'windup'; en.specialistTarget = { x: 0, z: -14, y: -12 };
    sim.tokens.melee.add(e); en.token = 1;
    sim.damageEnemy(e, 1, { source: 'gun', weak: true, fromX: 0, fromZ: -15 });
    expect(en.state).toBe('stagger');
    expect(en.specialistTarget).toBeUndefined();
    expect(sim.tokens.melee.has(e)).toBe(false);
  });

  it('Root Tender targets an ally on the same floor and completes a temporary tether', () => {
    const sim = tower(-2);
    sim.startRound();
    const caster = spawn(sim, 'root_tender', 0, -9);
    const ally = sim.spawnEnemy('hooded_servant', 1, -10);
    const en = sim.world.get(caster, 'enemy')!;
    sim.world.flush(); en.t = 0; sim.fewLeft = false;
    stepEnemies(sim, 1 / 60);
    expect(en.state).toBe('aim');
    expect(en.specialistAlly).toBe(ally);
    en.t = 0;
    stepEnemies(sim, 1 / 60);
    expect(sim.world.get(ally, 'enemy')!.specialistBoostUntil).toBe(sim.time + 4);
  });
});

describe('signature lesson settlement', () => {
  it('shows every floor-specific purchase and waits for the floor clear', () => {
    const sim = tower();
    for (const floor of FLOORS) {
      onFloor(sim, floor);
      const id = lessonOnFloor(floor)!;
      const sign = sim.arena.interactables.find(it => it.ref === 'signature-lesson')!;
      expect(hordeInteractionDisplay(sim, sign)).toMatchObject({ name: HORDE_LESSONS[id].name, cost: HORDE_LESSONS[id].cost, state: 'locked' });
      expect(sim.purchaseSignatureLesson(floor)).toBe(false);
    }
  });

  it('does not debit for a duplicate or for a replacement that was not confirmed', () => {
    const sim = tower();
    sim.phase = 'intermission';
    for (const floor of [0, -1]) {
      onFloor(sim, floor); sim.floorState.clears = 1;
      expect(sim.purchaseSignatureLesson(floor)).toBe(true);
      expect(sim.purchaseSignatureLesson(floor)).toBe(false);
    }
    onFloor(sim, 1); sim.floorState.clears = 1;
    const before = sim.valor;
    const quote = sim.signatureLessonQuote(1)!;
    expect(quote.replaces).toBe('wall_drill');
    expect(quote.description).toContain('Replaces Wall Drill');
    expect(sim.purchaseSignatureLesson(1)).toBe(false);
    expect(sim.purchaseSignatureLesson(1, undefined, 'masons_grip')).toBe(false);
    expect(sim.valor).toBe(before);
    expect(sim.purchaseSignatureLesson(1, undefined, quote.replaces)).toBe(true);
    expect(sim.valor).toBe(before - HORDE_LESSONS.witness_timing.cost);
    expect(sim.hordeLessons.active(sim.valorPool())).toEqual(['masons_grip', 'witness_timing']);
  });

  it('keeps participant effects separate and consumes bounded buffs', () => {
    const lessons = new HordeLessons();
    expect(lessons.learn('P1', 'bilge_guard')).toBe(true);
    expect(lessons.learn('P2', 'crown_tempo')).toBe(true);
    expect(lessons.perfectParry('P1', 2).cues).toEqual(['bilge_guard']);
    expect(lessons.perfectParry('P2', 2).cues).toEqual(['crown_tempo']);
    expect(lessons.absorb('P2', 3, 12)).toBe(12);
    expect(lessons.absorb('P1', 3, 10)).toBe(0);
    expect(lessons.absorb('P1', 4, 10)).toBe(6);
    expect(lessons.meleeReach('P1', 4)).toBe(0);
    expect(lessons.meleeReach('P2', 4)).toBe(.25);
    expect(lessons.meleeReach('P2', 5)).toBe(0);
    expect(lessons.perfectParry('P1', 6).cues).toEqual([]);
  });

  it('Orrery only discounts one funded cast after an eligible weak-point hit', () => {
    const sim = tower(2); sim.phase = 'intermission'; sim.floorState.clears = 1;
    expect(sim.purchaseSignatureLesson(2)).toBe(true);
    const p = sim.player, key = sim.valorPool();
    p.focus = 30; sim.time = 2;
    expect(spendResource(sim, p, 10, true)).toBe(true);
    expect(sim.hordeLessons.precision(key, 3)).toBe(true);
    expect(sim.hordeLessons.spellPrice(key, 3, 10)).toBe(5);
    expect(spendResource(sim, p, 10)).toBe(true);
    expect(spendResource(sim, p, 10, true)).toBe(true);
    expect(p.focus).toBe(5);
    expect(sim.hordeLessons.spellPrice(key, 3, 10)).toBe(10);
    expect(sim.hordeLessons.precision(key, 4)).toBe(false);
  });
});
