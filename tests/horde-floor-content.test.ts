import { describe, expect, it, vi } from 'vitest';
import { HordeTowerSim, type HordeTowerOptions } from '../src/game/horde-tower';
import { buildTowerFloor, FLOOR_HEIGHT, setTowerStairAccess, stairHeight, towerStairGateClosed, towerPressure } from '../src/game/horde-tower-map';
import { floorDesign, floorOffers, floorSpecialty, HORDE_ROOM_IDS, makeFloorItem, LESSON_CAPS } from '../src/game/horde-floor-content';
import { hordeInteractionDisplay, hordeWallDisplays, hordeWallOfferForPrompt } from '../src/game/horde-prices';
import { roomHazardPhase } from '../src/game/horde-floor-layout';
import { towerFloorDressing, towerStairFrames, towerFloorHazards, drawHordeWallDisplay, drawHordeWallDisplays, drawAndroidHordePurchase } from '../src/game/render/horde-tower';
import { MeshBuilder } from '../src/engine/render/mesh';
import { setDoorOpen } from '../src/game/map';
import { makeDoorInteractables } from '../src/game/interact';
import { emptyCommand } from '../src/game/types';
import { spawnCompanions } from '../src/game/companions';
import { WEAPONS } from '../src/game/data/weapons';
import { giveWeapon } from '../src/game/player';
import { HEROES } from '../src/game/data/heroes';

const FLOORS = [-4, -3, -2, -1, 0, 1, 2, 3, 4];
const tower = (options: Partial<HordeTowerOptions> = {}) => new HordeTowerSim({ hero: 'christian', seed: 71, startValor: 100000, ...options });
function onFloor(s: HordeTowerSim, floor: number) {
  s.floor = floor; s.floors.set(floor, s.newState(buildTowerFloor(floor, 71))); s.useArena(s.floorState.arena);
  s.unlocked.add(floor); s.floorState.clears = 1; s.phase = 'intermission'; s.phaseT = 10000; s.stats.roundsSurvived = 12;
  s.arena.doors.forEach((_, i) => setDoorOpen(s.arena, i, true));
  Object.assign(s.playerTf, { y: floor * 12, py: floor * 12 });
}
function toward(s: HordeTowerSim, x: number, z: number) {
  const speed = HEROES[s.player.hero].speed * s.player.speedMul;
  const dx = x - s.playerTf.x, dz = z - s.playerTf.z, n = Math.hypot(dx, dz), gain = Math.min(1, n / (speed / 60));
  return { ...emptyCommand(), moveX: n > .02 ? -dx / n * gain : 0, moveY: n > .02 ? dz / n * gain : 0 };
}
function walk(s: HordeTowerSim, x: number, z: number, human = false) {
  for (let i = 0; i < 1400 && s.stair && Math.hypot(s.playerTf.x - x, s.playerTf.z - z) > .03; i++) {
    const command = toward(s, x, z), before = { ...s.playerTf };
    s.step(1 / 60, command, human ? command : emptyCommand());
    expect(Math.hypot(s.playerTf.x - before.x, s.playerTf.z - before.z)).toBeLessThanOrEqual(HEROES[s.player.hero].speed * s.player.speedMul / 60 + 1e-5);
    expect(Math.abs(s.playerTf.y - before.y)).toBeLessThan(.13);
  }
}
function travel(s: HordeTowerSim, to: number, human = false) {
  const side = Math.sign(to - s.floor), height = s.floor * 12;
  Object.assign(s.playerTf, { x: side * 8, px: side * 8, z: -22, pz: -22, y: height, py: height });
  if (human) Object.assign(s.world.get(s.companions[0].e, 'tf')!, { ...s.playerTf });
  expect(s.beginStair(to)).toBe(true);
  walk(s, side * 8, -54, human); walk(s, -side * 8, -54, human); walk(s, -side * 8, -23.8, human);
  expect(s.floor).toBe(to); expect(s.stair).toBeNull(); expect(s.playerTf.y).toBe(to * 12);
}

describe('unlocked Horde stair travel across round phases', () => {
  const pairs = Array.from({ length: 8 }, (_, i) => i - 4).flatMap(from => [{ from, to: from + 1 }, { from: from + 1, to: from }]);
  it.each(pairs)('walks the complete combat flight in world coordinates ($from -> $to)', ({ from, to }) => {
    const s = tower({ godMode: true }); onFloor(s, from); s.startRound(); s.spawnTimer = 10000;
    travel(s, to); expect(s.phase).toBe('combat'); expect(s.round).toBe(1);
    expect(s.pressure).toEqual(towerPressure(to));
  });
  it.each([1, -1])('keeps enemies and projectiles alive and in world space during a combat crossing (%i)', to => {
    const s = tower({ godMode: true }); s.stats.roundsSurvived = 12; s.startRound(); s.spawnTimer = 10000;
    const enemy = s.spawnEnemy('orc_grunt', 0, -12); s.world.get(enemy, 'actor')!.bound = 10000;
    const e = s.world.create();
    s.world.add(e, 'tf', { x: 0, px: 0, y: 1.4, py: 1.4, z: -18, pz: -18, yaw: 0, vx: 0, vy: 0, vz: 0 });
    s.world.add(e, 'proj', { kind: 'bolt', team: 0, dmg: 1, radius: .3, life: 1000, hitList: [], pierce: 0, homing: -1, turn: 0, reflectable: false, absorbable: false, owner: s.player.e, gravity: 0, knock: 0, stun: 0, dispel: false, eatsProjectiles: false, color: [1, 1, 1] });
    const initialTimer = s.spawnTimer;
    travel(s, to);
    expect(s.phase).toBe('combat'); expect(s.round).toBe(1); expect(s.spawnTimer).toBeLessThan(initialTimer);
    expect(s.aliveEnemies()).toContain(enemy); expect(s.floorEnemyCount(0)).toBe(1); expect(s.world.get(enemy, 'tf')!.y).toBe(0);
    expect(s.world.get(e, 'proj')!.life).toBeLessThan(1000); expect(s.world.get(e, 'tf')!.y).toBe(1.4);
    const saved = { ...s.world.get(enemy, 'tf')! }, enemyTime = s.world.get(enemy, 'enemy')!.animT;
    s.step(.1);
    expect(s.world.get(enemy, 'tf')).toMatchObject({ x: saved.x, y: saved.y, z: saved.z });
    expect(s.world.get(enemy, 'enemy')!.animT).toBeGreaterThan(enemyTime);
    expect(s.world.get(enemy, 'actor')!.dead).toBe(false);
    // No premature wave clear while a living enemy remains on another floor.
    s.spawned = s.toSpawn; s.stepDirector(.1); expect(s.phase).toBe('combat');
    s.spawned = 0; s.spawnTimer = 10000; travel(s, 0);
    expect(s.world.get(e, 'proj')).toBeDefined(); expect(s.world.get(enemy, 'actor')!.dead).toBe(false);
  });
  it.each([1, -1])('preserves human co-op physical walking and combat elevation (%i)', to => {
    const s = tower({ godMode: true }); spawnCompanions(s, [{ hero: 'natalie', level: 1, human: true }]);
    s.stats.roundsSurvived = 12; s.startRound(); s.spawnTimer = 10000;
    travel(s, to, true);
    expect(s.world.get(s.companions[0].e, 'tf')!.y).toBe(to * 12);
    expect(s.companions[0].human).toBe(true);
  });
  it('cannot shoot a retained enemy through another storey with a hitscan weapon', () => {
    const s = tower({ godMode: true }); s.stats.roundsSurvived = 12; s.startRound(); s.spawnTimer = 10000;
    const original = s.spawnEnemy('orc_grunt', 0, -12); s.world.get(original, 'actor')!.bound = 10000;
    travel(s, 1);
    const enemy = s.spawnEnemy('orc_grunt', 0, -12), actor = s.world.get(enemy, 'actor')!; actor.bound = 10000;
    const hp = s.world.get(original, 'actor')!.hp, activeHp = actor.hp;
    Object.assign(s.playerTf, { x: 0, px: 0, z: -20, pz: -20 });
    giveWeapon(s, s.player, 'service_pistol'); s.player.mode = s.player.lastRanged = 'gun'; s.player.swapT = 0; s.player.adsT = 1;
    s.step(1 / 120, { ...emptyCommand(), eyeX: 0, eyeY: 13.35, eyeZ: -24, aim: true, firePress: true });
    expect(actor.hp).toBeLessThan(activeHp); expect(s.world.get(original, 'actor')!.hp).toBe(hp);
  });
  it.each(['combat', 'intermission'] as const)('walking into a purchased mouth needs no new hold or payment (%s)', phase => {
    const s = tower(); s.unlocked.add(1); setTowerStairAccess(s.arena, s.unlocked); s.phase = phase; s.spawnTimer = 10000; s.phaseT = 1000; s.toSpawn = 100;
    Object.assign(s.playerTf, { x: 8, px: 8, z: -24.9, pz: -24.9 }); const valor = s.valor;
    for (let i = 0; i < 20 && !s.stair; i++) s.step(1 / 60, { ...emptyCommand(), moveY: -1 });
    expect(s.stair?.to).toBe(1); expect(s.valor).toBe(valor);
  });
  it('leaves purchased gates and the former sanctuary traversable after round transitions', () => {
    const s = tower(); s.unlocked.add(1); setTowerStairAccess(s.arena, s.unlocked);
    const open = new MeshBuilder(); towerStairFrames(open, s.arena);
    expect(towerStairGateClosed(s.arena, 'up')).toBe(false);
    expect(s.arena.grid.raycast(8, -28, 8, -24, .05)).toBe(1);
    s.startRound(); expect(s.arena.doors.find(d => d.id === 'd_sb')!.open).toBe(true);
    expect(s.arena.grid.raycast(8, -28, 8, -24, .05)).toBe(1);
    s.endRound(); expect(towerStairGateClosed(s.arena, 'up')).toBe(false);
    const closed = new MeshBuilder(); towerStairFrames(closed, buildTowerFloor(0, 71)); expect(open.count).toBeLessThan(closed.count);
  });
  it('uses the lower floor’s depth multiplier throughout a combat crossing', () => {
    const s = tower(); s.stats.roundsSurvived = 12; s.phase = 'combat'; s.spawnTimer = 10000; s.toSpawn = 100;
    Object.assign(s.playerTf, { x: 8, px: 8, z: -22, pz: -22 }); s.beginStair(1);
    walk(s, 8, -54); walk(s, -8, -54); walk(s, -8, -40);
    expect(s.stair!.progress).toBeGreaterThan(40);
    expect(s.incomingDamageMultiplier()).toBe(1); expect(s.outgoingDamageMultiplier()).toBe(1);
    expect(stairHeight(0, -8, -40)).toBeGreaterThan(6);
    walk(s, -8, -23.8);
    expect(s.incomingDamageMultiplier()).toBe(1.5);
  });
});

describe('nine useful catalogs and 108 discoverable room identities', () => {
  it('provides one uniquely named fixed offer and one secret per room', () => {
    const offers = FLOORS.flatMap(floor => [...floorOffers(floor)]);
    expect(offers).toHaveLength(108); expect(new Set(offers.map(o => o.id)).size).toBe(108); expect(new Set(offers.map(o => o.name)).size).toBe(108);
    for (const floor of FLOORS) {
      const arena = buildTowerFloor(floor, 71);
      expect(floorOffers(floor).map(o => o.zone)).toEqual(HORDE_ROOM_IDS);
      expect(arena.interactables.filter(i => i.ref === 'room-secret')).toHaveLength(12);
      for (const offer of floorOffers(floor)) {
        expect(offer.cost).toBeGreaterThan(0); expect(Number.isInteger(offer.cost)).toBe(true);
        expect(offer.affixes.every(a => a.v > 0 && a.v <= (a.id === 'parryMs' ? 22 : .3))).toBe(true);
        if (offer.kind === 'equipment') expect(makeFloorItem(offer, 'christian').affixes).toEqual(offer.affixes);
      }
      const stock = floorOffers(floor).find(o => o.zone === 'gallery')!;
      expect(stock.affixes).toEqual([{ id: floorSpecialty(floor).affix, v: floorSpecialty(floor).value }]);
    }
  });
  it('has nine distinct collision plans, prop silhouettes and structural accents', () => {
    const arenas = FLOORS.map(f => buildTowerFloor(f, 71));
    expect(new Set(arenas.map(a => JSON.stringify([...a.grid.solid]))).size).toBe(9);
    expect(new Set(arenas.map(a => JSON.stringify(a.props))).size).toBe(9);
    expect(new Set(FLOORS.map(f => floorDesign(f).shape)).size).toBe(9);
    const structural = arenas.map(a => { const m = new MeshBuilder(); towerFloorDressing(m, a); return JSON.stringify(m.data.filter((_, i) => i % 11 < 3)); });
    expect(new Set(structural).size).toBe(9);
    for (const a of arenas) expect(a.hordeHazards!.length).toBeGreaterThan(0);
    for (const f of FLOORS.filter(f => f !== 0)) expect(buildTowerFloor(f, 71).interactables.filter(i => i.kind === 'rack').map(i => i.ref)).toEqual(floorSpecialty(f).weapons);
  });
  it.each(FLOORS)('shows warning and active hazard geometry and exact floor risk on floor %i', floor => {
    const a = buildTowerFloor(floor, 71), h = a.hordeHazards![0];
    expect(h).toBeDefined();
    const warningTime = h.period - 1 - h.offset, activeTime = h.period - h.offset;
    expect(roomHazardPhase(h, warningTime)).toBe('warning'); expect(roomHazardPhase(h, activeTime)).toBe('active');
    const warning = new MeshBuilder(), active = new MeshBuilder(); towerFloorHazards(warning, a, warningTime); towerFloorHazards(active, a, activeTime);
    expect(active.count).toBeGreaterThan(0); expect(active.data).not.toEqual(warning.data);
    expect(towerPressure(floor).damage).toBe(towerPressure(-floor).damage);
  });
  it('claims a room secret only once and never before the floor clear', () => {
    const s = tower(), secret = s.interactables.find(i => i.ref === 'room-secret')!;
    s.towerPrompt(secret)!.run(); expect(s.bonusXp).toBe(0);
    s.floorState.clears = 1; const prompt = s.towerPrompt(secret)!; prompt.run(); const xp = s.bonusXp; prompt.run();
    expect(xp).toBeGreaterThan(0); expect(s.bonusXp).toBe(xp); expect(s.towerPrompt(secret)).toBeNull();
  });
});

describe('atomic bounded floor purchases', () => {
  it('denies full capacity without charging, claiming, consuming RNG or salvaging', () => {
    const s = tower(); onFloor(s, 0); s.packMax = 0;
    const it = s.interactables.find(i => i.ref === 'stock')!, before = s.valor;
    const roll = vi.spyOn(s.lootRng, 'next'); s.towerPrompt(it)!.run();
    expect(s.valor).toBe(before); expect(s.pack).toHaveLength(0); expect(s.salvaged).toBe(0);
    expect(s.floorState.claimed.has(it.id)).toBe(false); expect(it.active).not.toBe(false); expect(roll).not.toHaveBeenCalled();
    expect(hordeInteractionDisplay(s, it)!.state).toBe('full');
  });
  it.each([false, 'throw'] as const)('refunds the raw reservation when insertion rejects (%s)', failure => {
    const s = tower({ floorPurchaseHooks: { canReceiveItem: () => true, receiveItem: () => { if (failure === 'throw') throw new Error('bank closed'); return false; } } });
    onFloor(s, 4); const before = s.valor, it = s.interactables.find(i => i.ref === 'stock')!;
    s.floorState.trait = 0; s.towerPrompt(it)!.run();
    expect(s.valor).toBe(before); expect(s.floorState.claimed.has(it.id)).toBe(false); expect(s.pack).toHaveLength(0);
    expect(s.events.some(e => e.t === 'purchase')).toBe(false);
  });
  it('rechecks a capacity change between displaying and executing a purchase', () => {
    let room = true; const receiveItem = vi.fn(() => true);
    const s = tower({ floorPurchaseHooks: { canReceiveItem: () => room, receiveItem } }); onFloor(s, 0);
    const it = s.interactables.find(i => i.ref === 'stock')!, prompt = s.towerPrompt(it)!, before = s.valor; room = false;
    prompt.run(); expect(s.valor).toBe(before); expect(receiveItem).not.toHaveBeenCalled(); expect(s.floorState.claimed.has(it.id)).toBe(false);
  });
  it('rejects callback re-entry and stale repeated purchases, delivering and charging once', () => {
    const delivered: unknown[] = []; const s = tower(); onFloor(s, 0);
    s.floorPurchaseHooks = { canReceiveItem: () => true, receiveItem: (item, request) => { expect(s.purchaseFloorOffer(request.offer!.id)).toBe(false); delivered.push(item); return true; } };
    const it = s.interactables.find(i => i.ref === 'stock')!, prompt = s.towerPrompt(it)!, before = s.valor;
    prompt.run(); prompt.run();
    expect(delivered).toHaveLength(1); expect(s.valor).toBe(before - floorSpecialty(0).cost); expect(s.pack).toHaveLength(0);
    expect(s.events.filter(e => e.t === 'purchase')).toHaveLength(1); expect(hordeInteractionDisplay(s, it)!.state).toBe('owned');
  });
  it('never invokes insertion for an unaffordable purchase', () => {
    const receiveItem = vi.fn(() => true), s = tower({ floorPurchaseHooks: { receiveItem } }); onFloor(s, 0); s.valor = 0;
    const it = s.interactables.find(i => i.ref === 'stock')!; s.towerPrompt(it)!.run();
    expect(receiveItem).not.toHaveBeenCalled(); expect(s.floorState.claimed.has(it.id)).toBe(false); expect(s.valor).toBe(0);
  });
  it('rechecks room, clear and round state when an old purchase prompt is executed', () => {
    const s = tower(); onFloor(s, 0); const it = s.interactables.find(i => i.ref === 'stock')!, before = s.valor;
    const prompt = s.towerPrompt(it)!;
    s.phase = 'combat'; prompt.run(); expect(s.valor).toBe(before);
    s.phase = 'intermission'; s.floorState.clears = 0; prompt.run(); expect(s.valor).toBe(before);
    s.floorState.clears = 1; setDoorOpen(s.arena, s.arena.doors.findIndex(d => d.id === 'gallery-gate'), false); prompt.run(); expect(s.valor).toBe(before);
    expect(s.floorState.claimed.has(it.id)).toBe(false);
  });
  it('keeps a full-capacity free cache discoverable without claiming or issuing rewards', () => {
    const s = tower(); onFloor(s, 0); s.packMax = 0; const it = s.interactables.find(i => i.ref === 'cache')!;
    const before = s.valor; s.towerPrompt(it)!.run(); expect(s.valor).toBe(before); expect(s.bonusXp).toBe(0); expect(s.floorState.claimed.has(it.id)).toBe(false);
    s.packMax = 1; s.towerPrompt(it)!.run(); expect(s.pack).toHaveLength(1); expect(s.floorState.claimed.has(it.id)).toBe(true);
  });
  it('caps lessons across all floors and takes no payment after the total cap', () => {
    const s = tower();
    for (const floor of FLOORS) { onFloor(s, floor); for (const offer of floorOffers(floor).filter(o => o.kind === 'lesson')) s.purchaseFloorOffer(offer.id); }
    for (const [stat, cap] of Object.entries(LESSON_CAPS)) expect(s.lessonGains[stat as keyof typeof s.lessonGains]).toBeCloseTo(cap!);
    onFloor(s, 0); const before = s.valor;
    for (const offer of floorOffers(0).filter(o => o.kind === 'lesson')) expect(s.purchaseFloorOffer(offer.id)).toBe(false);
    expect(s.valor).toBe(before);
  });
});

describe('Horde price and wall display coverage', () => {
  function recordWallCanvas() {
    const text: { value: string; font: string; color: string; maxWidth: number }[] = [];
    const ctx = {
      font: '', fillStyle: '', save: vi.fn(), restore: vi.fn(), translate: vi.fn(), scale: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(),
      lineTo: vi.fn(), closePath: vi.fn(), fill: vi.fn(), stroke: vi.fn(), measureText: (value: string) => ({ width: value.length * 5 }),
      fillRect: vi.fn(), strokeRect: vi.fn(),
      fillText: vi.fn(function (this: { font: string; fillStyle: string }, value: string, _x: number, _y: number, maxWidth: number) {
        text.push({ value, font: this.font, color: this.fillStyle, maxWidth });
      }),
    };
    return { ctx, canvas: ctx as unknown as CanvasRenderingContext2D, text };
  }
  it.each(FLOORS)('covers every Valor service and every room purchase on floor %i', floor => {
    const s = tower(); onFloor(s, floor); s.valor = 0;
    for (const it of [...s.arena.interactables, ...makeDoorInteractables(s.arena)]) {
      if (!['door', 'rack', 'catalogue', 'font', 'lamp', 'trap', 'scouting', 'witness_desk'].includes(it.kind) && it.ref !== 'stock' && !it.ref?.startsWith('offer:') && it.ref !== 'up' && it.ref !== 'down') continue;
      const display = hordeInteractionDisplay(s, it)!; expect(display, it.id).not.toBeNull();
      expect(display.price).toBe(`${display.cost} Valor`); expect(display.name.length).toBeGreaterThan(0); expect(display.description.length).toBeGreaterThan(0);
      expect(Number.isInteger(display.cost)).toBe(true);
      if (it.kind === 'rack') expect(display.cost).toBe(WEAPONS[it.ref!].cost);
      if (it.ref === 'stock' || it.ref?.startsWith('offer:')) { const prompt = s.towerPrompt(it)!; expect(prompt.cost).toBe(display.cost); expect(prompt.text).toContain(`${display.cost} Valor`); }
      expect(display.y).toBe(floor * FLOOR_HEIGHT + 2.1);
    }
    expect(hordeWallDisplays(s).filter(d => d.floor === floor && (d.id.startsWith('offer:') || d.id === 'floor-stock'))).toHaveLength(12);
  });
  it('shows locked floor and forge prices before any prerequisite is met', () => {
    const s = tower(), stair = s.interactables.find(i => i.ref === 'up')!, font = s.interactables.find(i => i.kind === 'font')!;
    expect(s.towerPrompt(stair)!.text).toContain('1250 Valor'); expect(hordeInteractionDisplay(s, stair)!.state).toBe('locked');
    expect(hordeInteractionDisplay(s, font)!.price).toBe('5000 Valor'); expect(hordeInteractionDisplay(s, font)!.state).toBe('locked');
  });
  it('still includes the exact purchase price when a legacy effect already mentions Valor', () => {
    const s = tower(); onFloor(s, 0); const lamp = s.interactables.find(i => i.kind === 'lamp' && i.ref === 'eastern')!;
    Object.assign(s.playerTf, { x: lamp.x, px: lamp.x, z: lamp.z, pz: lamp.z });
    s.interactables = [lamp]; s.step(.01);
    expect(s.promptCost).toBe(3000); expect(s.promptText).toContain('3000 Valor');
  });
  it('draws the item, full effect, numeric price and affordability/ownership text', () => {
    const s = tower(); onFloor(s, 0); const d = hordeWallDisplays(s).find(d => d.id === 'floor-stock')!;
    const { canvas, text } = recordWallCanvas();
    drawHordeWallDisplay(canvas, d, 400, 400);
    const printed = text.map(row => row.value).join(' ');
    expect(printed).toContain(d.name); expect(printed).toContain(d.price); expect(printed).toContain(d.status); expect(printed).toContain('+8% Valor');
    expect(text.find(row => row.value === d.price)?.font).toMatch(/800 28px/);
    expect(text.find(row => row.value === d.status)?.font).toBe('13px sans-serif');
  });
  it('keeps exact larger prices inside the split viewport clear of the currency wallet', () => {
    const s = tower(); onFloor(s, 0);
    const base = hordeWallDisplays(s).find(d => d.id === 'floor-stock')!;
    const displays = [
      { ...base, id: 'near', name: 'Near armor', cost: 15000, price: '15000 Valor', x: 0, y: 1, z: 1 },
      { ...base, id: 'focused', name: 'Focused armor', x: 0, y: 1, z: 3 },
    ];
    const { ctx, canvas, text } = recordWallCanvas();
    const view = { playerTf: { x: 0, y: 0, z: 0 }, promptId: 'focused', wallDisplays: () => displays };
    const viewport = { x: 390, y: 0, width: 376, height: 1000 };
    const wallet = { x: 465, y: 175, width: 295, height: 115 };
    drawHordeWallDisplays(canvas, view as unknown as HordeTowerSim, () => ({ x: 393, y: 360 }), { scale: 2, width: 210, viewport, reserved: [wallet] });
    expect(ctx.scale.mock.calls).toEqual([[2, 2], [2, 2]]);
    expect(ctx.strokeRect).toHaveBeenCalledTimes(2);
    expect(text[0].value).toBe('Focused armor');
    expect(text.find(row => row.value === base.price)?.font).toMatch(/800 28px/);
    const compactPrice = text.find(row => row.value === '15000 Valor');
    expect(compactPrice?.font).toMatch(/800 20px/);
    expect(compactPrice?.maxWidth).toBeGreaterThan(80);
    const cards = ctx.fillRect.mock.calls.filter(([x, y]) => x === 0 && y === 0).map(([, , w, h], i) => {
      const [x, y] = ctx.translate.mock.calls[i];
      return { x, y, right: x + w * 2, bottom: y + h * 2 };
    });
    expect(cards).toHaveLength(2);
    for (const panel of cards) {
      expect(panel.x).toBeGreaterThan(viewport.x);
      expect(panel.y).toBeGreaterThan(viewport.y);
      expect(panel.right).toBeLessThan(viewport.x + viewport.width);
      expect(panel.bottom).toBeLessThan(viewport.y + viewport.height);
      expect(panel.right <= wallet.x || panel.x >= wallet.x + wallet.width || panel.bottom <= wallet.y || panel.y >= wallet.y + wallet.height).toBe(true);
    }
    const [first, other] = cards;
    expect(first.right <= other.x || first.x >= other.right || first.bottom <= other.y || first.y >= other.bottom).toBe(true);
  });
  it('colors price ink by real affordability and distinguishes owned and locked signs', () => {
    const s = tower(); onFloor(s, 0);
    const rack = s.interactables.find(i => i.kind === 'rack')!, font = s.interactables.find(i => i.kind === 'font')!;
    const ink = (display: NonNullable<ReturnType<typeof hordeInteractionDisplay>>) => {
      const { canvas, text } = recordWallCanvas();
      drawHordeWallDisplay(canvas, display, 400, 400);
      return text.find(row => row.value === display.price)?.color;
    };
    s.valor = 0;
    const short = hordeInteractionDisplay(s, rack)!;
    const locked = hordeInteractionDisplay(s, font)!;
    s.valor = short.cost;
    const affordable = hordeInteractionDisplay(s, rack)!;
    expect(short.state).toBe('unaffordable'); expect(affordable.state).toBe('available');
    expect(short.price).toBe(affordable.price); expect(locked.state).toBe('locked');
    const owned = { ...affordable, state: 'owned', status: 'Owned / unlocked' } as const;
    expect(new Set([ink(short), ink(affordable), ink(locked), ink(owned)]).size).toBe(4);
  });
  it('resolves the focused Android offer including purchase-specific hold IDs', () => {
    const s = tower(); onFloor(s, 0);
    const rack = s.interactables.find(it => it.kind === 'rack')!;
    const bench = s.interactables.find(it => it.id === 'powderwright-bench')!;
    const lesson = s.interactables.find(it => it.ref === 'signature-lesson')!;
    const door = s.interactables.find(it => it.kind === 'door')!;
    expect(hordeWallOfferForPrompt(s, null)).toBeNull();
    expect(hordeWallOfferForPrompt(s, 'bar_0')).toBeNull();
    expect(hordeWallOfferForPrompt(s, rack.id)).toMatchObject({ id: rack.id, cost: WEAPONS[rack.ref!].cost });
    expect(hordeWallOfferForPrompt(s, `${bench.id}:0:inventory-uid`)).toMatchObject({ id: bench.id });
    expect(hordeWallOfferForPrompt(s, s.signatureLessonPrompt(lesson)!.id)).toMatchObject({ id: lesson.id });
    expect(hordeWallOfferForPrompt(s, door.id)).toMatchObject({ id: door.id });
  });
  it('keeps the focused Android card small and peripheral, with the exact contribution and action', () => {
    const s = tower(); onFloor(s, 0);
    const stair = s.interactables.find(it => it.ref === 'up')!;
    const display = hordeInteractionDisplay(s, stair)!;
    const { canvas, ctx, text } = recordWallCanvas();
    const viewport = { x: 0, y: 96, width: 1688, height: 684 };
    const reserved = [{ x: 0, y: 410, width: 466, height: 370 }, { x: 1200, y: 380, width: 488, height: 400 }];
    const rect = drawAndroidHordePurchase(canvas, display, { viewport, reserved, scale: 2, cost: 900, balance: 900,
      glyph: 'Hold Interact', hold: true, progress: .5 })!;
    expect(rect.x).toBeGreaterThan(466);
    expect(rect.x + rect.width).toBeLessThan(1200);
    expect(rect.y).toBeGreaterThan(780 * .74);
    expect(rect.width / 2).toBeLessThanOrEqual(246);
    expect(rect.height / 2).toBeLessThan(78);
    expect(ctx.strokeRect).toHaveBeenCalledTimes(1);
    expect(text.map(row => row.value).join(' ')).toContain(display.name);
    expect(text.find(row => row.value === '900 Valor')?.font).toBe('800 20px sans-serif');
    expect(text.some(row => row.value === 'Hold Interact')).toBe(true);
    expect(text.some(row => row.value === display.price || row.value === display.description)).toBe(false);
    expect(ctx.fillRect).toHaveBeenCalledWith(1, rect.height / 2 - 3, (rect.width / 2 - 2) / 2, 2);
  });
  it('uses a quiet upper slot on a narrow Android screen and shows unaffordable prices clearly', () => {
    const s = tower(); onFloor(s, 0);
    const original = hordeWallOfferForPrompt(s, s.interactables.find(it => it.kind === 'rack')!.id)!;
    const display = { ...original, name: 'Magisterium Long-Carbine Refit' };
    const { canvas, text } = recordWallCanvas();
    const viewport = { x: 0, y: 48, width: 568, height: 272 };
    const reserved = [{ x: 0, y: 146, width: 236, height: 174 }, { x: 334, y: 146, width: 234, height: 174 },
      { x: 420, y: 12, width: 144, height: 110 }];
    const rect = drawAndroidHordePurchase(canvas, display, { viewport, reserved, scale: 1, cost: 12000, balance: 500,
      glyph: 'Hold Interact', hold: true, progress: 0 })!;
    expect(rect.y).toBe(54);
    expect(rect.y + rect.height).toBeLessThan(144);
    expect(rect.x + rect.width).toBeLessThan(420);
    expect(text.map(row => row.value).join(' ')).toContain(display.name);
    expect(text.some(row => row.value === '12,000 Valor')).toBe(true);
    expect(text.some(row => row.value === 'Need 11,500 more Valor')).toBe(true);
  });
  it.each([false, true])('keeps the exact price on the 640×360 mirrored layout (upper slot reserved: %s)', upperSlotReserved => {
    const s = tower(); onFloor(s, 0);
    const display = hordeWallOfferForPrompt(s, 'floor-rack-0')!;
    const { canvas, ctx, text } = recordWallCanvas();
    ctx.measureText = value => ({ width: value.length * .55 * Number(/(\d+)px/.exec(ctx.font)?.[1] ?? 14) });
    const viewport = { x: 0, y: 44, width: 640, height: 316 };
    const reserved = [
      { x: 37.359, y: 17.359, width: 134.469, height: 64 }, // Menu and Map
      { x: 296, y: 86, width: 336, height: 61 }, // currency wallet
      { x: 37.359, y: 121.687, width: 241.266, height: 76 },
      { x: 403.687, y: 133.687, width: 204.954, height: 64 },
      { x: 37.359, y: 204.171, width: 263.360, height: 134.469 },
      { x: 345.281, y: 204.171, width: 263.360, height: 134.469 },
    ];
    if (upperSlotReserved) reserved.push({ x: 171.828, y: 17.359, width: 468.172, height: 64 });
    const rect = drawAndroidHordePurchase(canvas, display, { viewport, reserved, scale: 1, cost: 250, balance: 250,
      glyph: 'Hold Interact', hold: true, progress: 0 })!;
    expect(rect.height).toBe(27);
    if (upperSlotReserved) expect(rect.y).toBeGreaterThanOrEqual(87);
    expect(rect.y + rect.height).toBeLessThan(121.687);
    expect(reserved.every(r => rect.x + rect.width <= r.x || r.x + r.width <= rect.x
      || rect.y + rect.height <= r.y || r.y + r.height <= rect.y)).toBe(true);
    expect(text.find(row => row.value === '250 Valor')?.font).toBe('800 20px sans-serif');
    expect(text.some(row => row.value.includes('Broken Axe Haft'))).toBe(true);
    expect(ctx.strokeRect).toHaveBeenCalledTimes(1);
  });
  it('omits the Android purchase card if no viewport edge can fit even its narrow version', () => {
    const s = tower(); onFloor(s, 0);
    const display = hordeWallOfferForPrompt(s, s.interactables.find(it => it.kind === 'rack')!.id)!;
    const { canvas, ctx, text } = recordWallCanvas();
    const viewport = { x: 0, y: 48, width: 568, height: 272 };
    const reserved = [{ x: 0, y: 48, width: 568, height: 110 }, { x: 0, y: 194, width: 568, height: 126 }];
    expect(drawAndroidHordePurchase(canvas, display, { viewport, reserved, scale: 1, cost: display.cost, balance: display.cost,
      glyph: 'Hold Interact', hold: true, progress: 0 })).toBeUndefined();
    expect(ctx.fillRect).not.toHaveBeenCalled();
    expect(text).toHaveLength(0);
  });
});
