import { describe, expect, it } from 'vitest';
import { Grid } from '../src/engine/grid';
import { MeshBuilder } from '../src/engine/render/mesh';
import { hordePurchaseIcon, hordeSignMount, purchaseIconShapes, weaponPurchaseIcon, type SignPolygon } from '../src/game/horde-wall-signs';
import { buildHordePurchaseSign, hordePurchaseArtCell, signTriangles } from '../src/game/render/horde-wall-signs';
import { hordeInteractionDisplay, hordeWallDisplays } from '../src/game/horde-prices';
import { HordeTowerSim } from '../src/game/horde-tower';
import { buildTowerFloor, FLOOR_HEIGHT } from '../src/game/horde-tower-map';
import { floorOffer } from '../src/game/horde-floor-content';
import { makeDoorInteractables } from '../src/game/interact';
import { setDoorOpen, type Arena, type Interactable } from '../src/game/map';
import { WEAPONS } from '../src/game/data/weapons';
import { LAMPS } from '../src/game/data/lamps';
import { emptyCommand } from '../src/game/types';
import { giveWeapon } from '../src/game/player';

const FLOORS = [-4, -3, -2, -1, 0, 1, 2, 3, 4];
function tower(floor = 0) {
  const s = new HordeTowerSim({ hero: 'christian', seed: 71, startValor: 100000, rank: 50 });
  s.floor = floor; s.floors.set(floor, s.newState(buildTowerFloor(floor, 71))); s.useArena(s.floorState.arena);
  s.unlocked.add(floor); s.floorState.clears = 1; s.phase = 'intermission'; s.phaseT = 10000; s.stats.roundsSurvived = 12;
  s.arena.doors.forEach((_, i) => setDoorOpen(s.arena, i, true));
  Object.assign(s.playerTf, { y: floor * FLOOR_HEIGHT, py: floor * FLOOR_HEIGHT });
  return s;
}
function buy(s: HordeTowerSim, point: Interactable) {
  Object.assign(s.playerTf, { x: point.x, px: point.x, z: point.z, pz: point.z });
  s.interactables = [point];
  for (let i = 0; i < 6; i++) s.step(.1, { ...emptyCommand(), interactHeld: true });
}
const area = (p: SignPolygon) => Math.abs(p.reduce((a, v, i) => { const n = p[(i + 1) % p.length]; return a + v[0] * n[1] - n[0] * v[1]; }, 0)) / 2;

describe('catalog-backed Horde purchase identity', () => {
  it.each(FLOORS)('represents every actual priced purchase on floor %i without changing the map', floor => {
    const s = tower(floor), arena = s.arena;
    const before = JSON.stringify({ interactables: arena.interactables, doors: arena.doors, props: arena.props });
    const collision = Array.from(arena.grid.solid), navigation = Array.from(arena.grid.navCost);
    for (const point of [...arena.interactables, ...makeDoorInteractables(arena)]) {
      const display = hordeInteractionDisplay(s, point); if (!display) continue;
      expect(display.icon.label.length, point.id).toBeGreaterThan(0);
      expect(purchaseIconShapes(display.icon).length, point.id).toBeGreaterThan(0);
      expect(hordePurchaseArtCell(display.icon.glyph), display.icon.glyph).toBeDefined();
      expect(Math.hypot(display.x - point.x, display.z - point.z), point.id).toBeLessThan(point.radius);
      expect(display.y).toBe(floor * FLOOR_HEIGHT + 2.1);
      if (point.kind === 'rack') {
        expect(display.icon.key).toBe(`weapon:${point.ref}`);
        expect(display.icon.label).toBe(WEAPONS[point.ref!].name);
        expect(display.cost).toBe(WEAPONS[point.ref!].cost);
      }
      if (point.kind === 'lamp') {
        expect(display.icon.label).toBe(LAMPS[point.ref as keyof typeof LAMPS].name);
        expect(display.cost).toBe(LAMPS[point.ref as keyof typeof LAMPS].cost);
      }
      const offer = point.kind === 'tower' ? floorOffer(floor, point.ref === 'stock' ? `offer:${floor}:gallery` : point.ref ?? '') : undefined;
      if (offer) { expect(display.icon.label).toBe(offer.name); expect(display.cost).toBe(offer.cost); }
    }
    expect(hordeWallDisplays(s).filter(d => d.floor === floor && (d.id.startsWith('offer:') || d.id === 'floor-stock'))).toHaveLength(12);
    expect(JSON.stringify({ interactables: arena.interactables, doors: arena.doors, props: arena.props })).toBe(before);
    expect(Array.from(arena.grid.solid)).toEqual(collision); expect(Array.from(arena.grid.navCost)).toEqual(navigation);
  });
  it('gives every catalog weapon a different silhouette even without color', () => {
    const shapes = Object.keys(WEAPONS).map(id => {
      const icon = weaponPurchaseIcon(id)!; expect(icon.label).toBe(WEAPONS[id].name);
      return JSON.stringify(purchaseIconShapes(icon).map(shape => shape.points));
    });
    expect(new Set(shapes).size).toBe(Object.keys(WEAPONS).length);
    const imageCells = Object.keys(WEAPONS).map(id => hordePurchaseArtCell(weaponPurchaseIcon(id)!.glyph));
    expect(imageCells.every(Boolean)).toBe(true);
    expect(new Set(imageCells.map(cell => JSON.stringify(cell))).size).toBe(imageCells.length);
  });
  it('distinguishes every lamp by its benefit, not only its color', () => {
    const shapes = Object.keys(LAMPS).map(ref => {
      const icon = hordePurchaseIcon({ id: ref, kind: 'lamp', ref, x: 0, z: 0, radius: 2, zone: 'bw' }, 0)!;
      expect(icon.label).toBe(LAMPS[ref as keyof typeof LAMPS].name);
      return JSON.stringify(purchaseIconShapes(icon).map(shape => shape.points));
    });
    expect(new Set(shapes).size).toBe(7);
  });
  it.each(FLOORS)('retains the exact icon-to-weapon purchase and Valor transaction on floor %i', floor => {
    const s = tower(floor), point = s.interactables.find(p => p.id === 'floor-rack-0')!;
    const shown = hordeInteractionDisplay(s, point)!, before = s.valor;
    buy(s, point);
    expect(s.player.spoils.some(w => w?.def.id === point.ref)).toBe(true);
    expect(before - s.valor).toBe(WEAPONS[point.ref!].cost);
    const after = hordeInteractionDisplay(s, point)!;
    expect(shown.icon.key).toBe(`weapon:${point.ref}`); expect(after.icon.label).toBe(shown.icon.label);
    expect(after.state).toBe('owned');
  });
  it('retains ammo refill behavior and adds an ammo badge only when ammo can be bought', () => {
    const s = tower(), point = s.interactables.find(p => p.ref === 'service_pistol')!;
    giveWeapon(s, s.player, 'service_pistol'); const owned = s.player.spoils.find(w => w?.def.id === point.ref)!;
    owned.gun!.mag = 0; owned.gun!.reserve = 0;
    const shown = hordeInteractionDisplay(s, point)!, before = s.valor;
    expect(shown.icon.key).toBe('weapon:service_pistol:ammo'); expect(shown.icon.badges).toContain('ammo');
    buy(s, point);
    expect(before - s.valor).toBe(WEAPONS.service_pistol.refill);
    expect(owned.gun!.mag).toBe(WEAPONS.service_pistol.gun!.mag); expect(owned.gun!.reserve).toBe(WEAPONS.service_pistol.gun!.reserve);
    expect(hordeInteractionDisplay(s, point)!.state).toBe('owned');
  });
  it('does not buy an unaffordable weapon or change inventory through icon generation', () => {
    const s = tower(), point = s.interactables.find(p => p.id === 'floor-rack-0')!;
    s.valor = 0; const before = s.player.spoils.map(w => w?.def.id);
    expect(hordeInteractionDisplay(s, point)!.state).toBe('unaffordable'); buy(s, point);
    expect(s.valor).toBe(0); expect(s.player.spoils.map(w => w?.def.id)).toEqual(before);
  });
  it('updates the Witness-Copy icon when its actual next weapon changes', () => {
    const s = tower(), point = s.interactables.find(p => p.kind === 'witness_desk')!;
    expect(hordeInteractionDisplay(s, point)!.icon.key).toBe('weapon:silver_blade');
    giveWeapon(s, s.player, 'silver_blade');
    const display = hordeInteractionDisplay(s, point)!;
    expect(display.icon.key).toBe('weapon:warden_sword'); expect(display.cost).toBe(WEAPONS.warden_sword.cost * 2);
    const before = s.valor; buy(s, point);
    expect(s.player.spoils.some(w => w?.def.id === 'warden_sword')).toBe(true); expect(before - s.valor).toBe(display.cost);
  });
  it('does not falsely promise a fixed Catalogue weapon, but shows its actual ready result', () => {
    const s = tower(), point = s.interactables.find(p => p.id === s.catalogue.desk)!;
    expect(hordeInteractionDisplay(s, point)!.icon.glyph).toBe('paper-bird');
    s.catalogue.state = 'ready'; s.catalogue.weapon = 'stone_dagger';
    expect(hordeInteractionDisplay(s, point)!.icon.key).toBe('weapon:stone_dagger');
  });
});

describe('attached, reachable and correctly rendered sign geometry', () => {
  it.each([[1, 0], [-1, 0], [0, 1], [0, -1]])('attaches to the actual wall facing the purchase point (%i,%i)', (dx, dz) => {
    const grid = new Grid(-6, -6, 12, 12); grid.solid.fill(0);
    if (dx) grid.fill(dx > 0 ? 2 : -3, -6, dx > 0 ? 3 : -2, 6, i => { grid.solid[i] = 10; });
    else grid.fill(-6, dz > 0 ? 2 : -3, 6, dz > 0 ? 3 : -2, i => { grid.solid[i] = 10; });
    const point: Interactable = { id: 'qa', kind: 'rack', ref: 'axe_haft', x: dx * 1.2, z: dz * 1.2, zone: 'bw', radius: 2.2 };
    const mount = hordeSignMount({ grid } as Arena, point);
    expect(mount.wall).toBe(true); expect(mount.nx).toBe(-dx); expect(mount.nz).toBe(-dz);
    expect(Math.hypot(mount.x - point.x, mount.z - point.z)).toBeCloseTo(.73);
    expect(grid.solidAt(mount.x, mount.z)).toBe(0);
  });
  it('does not move an interior shop to a distant wall or attach to a changing door', () => {
    const grid = new Grid(-6, -6, 12, 12); grid.solid.fill(0);
    grid.fill(1, -6, 2, 6, i => { grid.solid[i] = 9; grid.tag[i] = 0; });
    const point: Interactable = { id: 'qa', kind: 'rack', ref: 'axe_haft', x: 0, z: 0, zone: 'bw', radius: 2.2 };
    expect(hordeSignMount({ grid } as Arena, point)).toEqual({ x: 0, z: .9, nx: 0, nz: -1, wall: false });
  });
  it('preserves the actual area/cutouts of every catalog silhouette in its 3D triangles', () => {
    const icons = new Map<string, NonNullable<ReturnType<typeof hordePurchaseIcon>>>();
    for (const floor of FLOORS) for (const p of [...buildTowerFloor(floor, 71).interactables, ...makeDoorInteractables(buildTowerFloor(floor, 71))]) {
      const icon = hordePurchaseIcon(p, floor); if (icon) icons.set(icon.key, icon);
    }
    for (const id of Object.keys(WEAPONS)) { const icon = weaponPurchaseIcon(id)!; icons.set(icon.key, icon); }
    for (const icon of icons.values()) {
      for (const { points } of purchaseIconShapes(icon)) {
        const triangles = signTriangles(points);
        expect(triangles.length, icon.key).toBe(points.length - 2);
        expect(triangles.reduce((sum, t) => sum + area(t), 0), icon.key).toBeCloseTo(area(points), 8);
      }
      const mesh = new MeshBuilder(); buildHordePurchaseSign(mesh, { x: 0, z: 0, nx: 0, nz: -1, wall: true }, icon, [.8, .6, .2]);
      expect(mesh.count).toBeGreaterThan(24); expect(mesh.data.every(Number.isFinite), icon.key).toBe(true);
      const positions = mesh.data.filter((_, i) => i % 11 < 3);
      expect(Math.min(...positions)).toBeGreaterThan(-2); expect(Math.max(...positions)).toBeLessThan(4);
    }
  });
});
