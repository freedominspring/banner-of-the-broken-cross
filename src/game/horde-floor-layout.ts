import type { Arena, Prop } from './map';
import { floorDesign } from './horde-floor-content';

export type RoomHazard = { id: string; zone: string; x: number; z: number; radius: number; name: string; period: number; active: number; damage: number; offset: number };
declare module './map' { interface Arena { hordeHazards?: RoomHazard[]; hordeShapes?: { zone: string; cuts: [number, number, number, number][] }[] } }

/** Room edges, cover and hazards are authored independently of the common door graph.
 * Existing doors/breaches and interactable approaches always retain their clearance. */
export function dressFloorLayout(a: Arena, floor: number) {
  const design = floorDesign(floor), variant = floor + 4, g = a.grid;
  a.hordeShapes = []; a.hordeHazards = [];
  if (floor !== 0) {
    a.props = a.props.filter(p => p.rect[1] < -26); // retain the extraction doors
    for (const zone of a.zones!) g.fill(...zone.rect, i => { g.solid[i] = 0; g.navCost[i] = 1; });
  }
  const protectedRects = [
    ...a.interactables.map(i => [i.x - 2.5, i.z - 2.5, i.x + 2.5, i.z + 2.5]),
    ...a.doors.map(d => [d.rect[0] - 2, d.rect[1] - 2, d.rect[2] + 2, d.rect[3] + 2]),
    ...a.thresholds.map(t => [Math.min(t.spawn[0], t.inner[0]) - 2, Math.min(t.spawn[1], t.inner[1]) - 2, Math.max(t.spawn[0], t.inner[0]) + 2, Math.max(t.spawn[1], t.inner[1]) + 2]),
  ];
  const overlaps = (rect: readonly number[]) => protectedRects.some(r => rect[0] < r[2] && rect[2] > r[0] && rect[1] < r[3] && rect[3] > r[1]);
  const prop = (p: Prop) => {
    if (overlaps(p.rect)) return;
    a.props.push(p);
    if (p.solid !== false) g.fill(...p.rect, i => { g.solid[i] = p.h; g.navCost[i] = p.h < 1.3 ? 3 : 0; });
  };
  for (const [index, room] of a.zones!.entries()) {
    const [x0, z0, x1, z1] = room.rect, x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    const cuts: [number, number, number, number][] = [];
    // Different chamfers/alcoves create visibly different room silhouettes. Keep
    // stair mouths and shallow Font/engine chambers rectangular and accessible.
    if (room.id !== 'bw' && z1 - z0 > 15) {
      const width = 2 + variant % 4, depth = 2 + Math.floor(variant / 3);
      const candidates: [number, number, number, number][] = [[x0, z0, x0 + width, z0 + depth], [x1 - depth, z1 - width, x1, z1]];
      if (variant % 2 === 0) candidates.push([x1 - width, z0, x1, z0 + depth]);
      for (const rect of candidates) if (!overlaps(rect)) { cuts.push(rect); prop({ rect, h: 9, mat: design.material === 8 ? 1 : design.material, color: design.accent }); }
    }
    a.hordeShapes.push({ zone: room.id, cuts });
    if (floor !== 0) {
      const stone: Prop['mat'] = design.material === 8 ? 7 : design.material;
      const add = (dx: number, dz: number, w: number, d: number, h: number, mat: Prop['mat'] = stone) => prop({ rect: [x + dx - w / 2, z + dz - d / 2, x + dx + w / 2, z + dz + d / 2], h, mat, color: design.accent });
      const count = room.id === 'bw' || z1 - z0 < 15 ? 2 : 4;
      for (let n = 0; n < count; n++) {
        const sign = n % 2 ? 1 : -1, far = n < 2 ? -1 : 1;
        switch (design.shape) {
          case 'cross': add(sign * 6, far * 5, 5, 1.2, 2.4); add(sign * 6, far * 5, 1.2, 4, 2.4); break;
          case 'basins': add(sign * 6, far * 5, 4, 3, .05, 8); add(sign * 8, far * 5, .8, 3, .9); break;
          case 'alcoves': add(sign * 7, far * 5, 1.2, 5, 3.8, 2); add(sign * 5, far * 7, 3, 1, .8, 2); break;
          case 'buttresses': add(sign * 6, far * 5, 2, 2, 4.5, 1); add(sign * 6, far * 3, 3, 1.2, .7, 1); break;
          case 'cloister': add(sign * 7, far * 5, .8, .8, 5.8, 7); add(sign * 5, far * 6, 2, 1, .75, 7); break;
          case 'orbits': add(sign * (n < 2 ? 4 : 7), far * (n < 2 ? 7 : 3), 1.2, 1.2, 3, 4); break;
          case 'baffles': add(sign * 6, far * 5, n % 2 ? 1 : 4, n % 2 ? 4 : 1, 2.2, 7); break;
          case 'radial': add(sign * 6, far * 4, 2.5, 1, 1.1, 4); add(sign * 8, far * 6, 1, 1, 4.8, 4); break;
          case 'broken': break;
        }
      }
    }
    // Small, avoidable, visibly telegraphed hazards; the arrival room stays safe.
    if (!['bw', 'sb', 'gallery', 'vault'].includes(room.id) && z1 - z0 > 15) {
      const hx = x + (index % 2 ? 3 : -3), hz = z + 3;
      const hazard = design.hazard;
      if (!overlaps([hx - hazard.radius, hz - hazard.radius, hx + hazard.radius, hz + hazard.radius])) {
        a.hordeHazards.push({ ...hazard, id: `hazard:${floor}:${room.id}`, zone: room.id, x: hx, z: hz, offset: index * 1.7 });
        a.props = a.props.filter(p => !(p.rect[0] < hx + 2 && p.rect[2] > hx - 2 && p.rect[1] < hz + 2 && p.rect[3] > hz - 2));
        g.fill(hx - 2, hz - 2, hx + 2, hz + 2, i => { g.solid[i] = 0; g.navCost[i] = 1; });
      }
    }
  }
}

export function roomHazardPhase(h: RoomHazard, time: number): 'idle' | 'warning' | 'active' {
  const t = ((time + h.offset) % h.period + h.period) % h.period;
  return t < h.active ? 'active' : t >= h.period - 2 ? 'warning' : 'idle';
}
