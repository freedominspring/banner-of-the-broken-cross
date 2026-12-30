import type { MeshBuilder } from '../../engine/render/mesh';
import type { HordeRoomId } from '../horde-floor-content';
import type { Arena, Mat, Zone } from '../map';

type Color = [number, number, number];
type Finish = { material: Mat; color: Color };
type FinishPair = readonly [main: Finish, accent: Finish];
type Side = 'north' | 'south' | 'west' | 'east';
type Part = readonly [from: number, to: number, bottom: number, top: number, projection: number, accent?: true];

// Mineral, timber and metal grain all use the existing world shader. These
// are construction materials on moldings, brackets and built-in fittings.
const finishes: readonly FinishPair[] = [
  [{ material: 1, color: [.23, .20, .26] }, { material: 4, color: [.30, .25, .29] }],
  [{ material: 1, color: [.30, .37, .35] }, { material: 4, color: [.34, .43, .36] }],
  [{ material: 2, color: [.34, .26, .16] }, { material: 1, color: [.39, .39, .26] }],
  [{ material: 1, color: [.43, .38, .31] }, { material: 4, color: [.47, .38, .24] }],
  [{ material: 6, color: [.24, .19, .15] }, { material: 4, color: [.46, .35, .22] }],
  [{ material: 7, color: [.52, .47, .38] }, { material: 2, color: [.36, .28, .18] }],
  [{ material: 1, color: [.31, .34, .46] }, { material: 4, color: [.42, .40, .36] }],
  [{ material: 7, color: [.39, .45, .49] }, { material: 4, color: [.34, .41, .44] }],
  [{ material: 7, color: [.56, .47, .36] }, { material: 4, color: [.55, .42, .24] }],
];

type Pattern = { side: Side; width: number; parts: readonly Part[] };
const details: Record<HordeRoomId, Pattern> = {
  // Stepped masonry belt and short corbels around the arrival wing.
  bw: { side: 'south', width: 6, parts: [[-.5, .5, .12, .42, .18], [-.5, .5, .42, .51, .24, true], [-.5, .5, 3.1, 3.31, .17], [-.39, -.29, 2.65, 3.15, .26], [.29, .39, 2.65, 3.15, .26]] },
  // Shelf ledgers and stout end posts.
  ts: { side: 'west', width: 5.4, parts: [[-.5, .5, 1.18, 1.34, .24], [-.5, .5, 2.35, 2.49, .24], [-.5, .5, 3.47, 3.58, .24], [-.5, -.43, .34, 3.7, .13, true], [.43, .5, .34, 3.7, .13, true]] },
  // A shallow writing ledge with three timber brackets.
  pl: { side: 'east', width: 4.7, parts: [[-.5, .5, 1.27, 1.47, .27, true], [-.4, -.31, 1, 1.29, .18], [-.047, .047, 1, 1.29, .18], [.31, .4, 1, 1.29, .18], [-.5, .5, .18, .32, .13]] },
  ch: { side: 'east', width: 6.3, parts: [[-.5, .5, .31, .58, .17], [-.5, .5, .58, .66, .22, true], [-.38, -.32, .65, 3.72, .16], [.32, .38, .65, 3.72, .16], [-.5, .5, 3.64, 3.84, .18]] },
  // Two shallow pilasters with separate bases and caps.
  ek: { side: 'south', width: 5.4, parts: [[-.42, -.29, .22, 3.52, .2], [.29, .42, .22, 3.52, .2], [-.48, -.23, .18, .48, .27], [.23, .48, .18, .48, .27], [-.48, -.23, 3.44, 3.66, .27, true], [.23, .48, 3.44, 3.66, .27, true]] },
  bq: { side: 'west', width: 6, parts: [[-.5, .5, .12, .32, .15, true], [-.5, .5, .94, 1.18, .21, true], [-.45, -.39, .27, .98, .12], [-.15, -.09, .27, .98, .12], [.09, .15, .27, .98, .12], [.39, .45, .27, .98, .12]] },
  os: { side: 'south', width: 6.8, parts: [[-.5, .5, .51, .75, .23], [-.5, .5, 2.31, 2.48, .22], [-.5, .5, 4.02, 4.24, .22], [-.48, -.41, .66, 4.2, .19, true], [-.03, .03, .66, 4.2, .19, true], [.41, .48, .66, 4.2, .19, true]] },
  // The shallow service rooms receive flue and conduit surfaces on real walls.
  eh: { side: 'north', width: 4.5, parts: [[-.18, .18, .7, 3.38, .18], [-.22, .22, 1.3, 1.56, .25, true], [-.22, .22, 2.57, 2.77, .25, true], [-.36, .36, 3.34, 3.61, .24], [-.44, .44, .47, .74, .26]] },
  wr: { side: 'south', width: 5.4, parts: [[-.5, .5, 1.02, 1.23, .17, true], [-.35, .44, 2.63, 2.82, .19, true], [-.42, -.31, 1.17, 2.76, .21], [.29, .4, 1.16, 2.76, .21], [-.03, .04, .92, 1.32, .27], [.19, .25, 2.56, 2.89, .26]] },
  sb: { side: 'south', width: 4, parts: [[-.5, .5, .16, .39, .2], [-.42, -.29, .39, 3.12, .18], [.29, .42, .39, 3.12, .18], [-.47, .47, 3.05, 3.23, .23, true], [-.42, .42, 3.23, 3.36, .17]] },
  vault: { side: 'west', width: 5.2, parts: [[-.5, .5, .22, .56, .23], [-.5, .5, 2.98, 3.23, .18], [-.4, -.31, .52, 3.04, .24], [.31, .4, .52, 3.04, .24], [-.5, .5, .56, .66, .16, true], [-.5, .5, 2.88, 2.98, .16, true]] },
  gallery: { side: 'east', width: 5.6, parts: [[-.5, .5, .9, 1.11, .25, true], [-.5, .5, 2.15, 2.28, .17], [-.34, -.27, .36, 2.23, .17], [-.035, .035, .36, 2.23, .17], [.27, .34, .36, 2.23, .17]] },
};

type Edge = { side: Side; start: number; end: number; x: number; z: number; nx: number; nz: number };

function edges({ rect: [x0, z0, x1, z1] }: Zone): Edge[] {
  return [
    { side: 'north', start: x0, end: x1, x: 0, z: z0, nx: 0, nz: 1 },
    { side: 'south', start: x0, end: x1, x: 0, z: z1, nx: 0, nz: -1 },
    { side: 'west', start: z0, end: z1, x: x0, z: 0, nx: 1, nz: 0 },
    { side: 'east', start: z0, end: z1, x: x1, z: 0, nx: -1, nz: 0 },
  ];
}

function wallPoint(edge: Edge, along: number, depth: number): [number, number] {
  return edge.nx ? [edge.x + depth * edge.nx, along] : [along, edge.z + depth * edge.nz];
}

/** Add one shallow wall assembly per room to the floor's static mesh. Wall
 * backing must be a rendered full wall, since railings can share its grid mask. */
export function towerRoomDetail(mesh: MeshBuilder, arena: Arena, backingWallAt: (x: number, z: number) => boolean) {
  const finish = arena.hordeFloor === undefined ? undefined : finishes[arena.hordeFloor + 4];
  if (!finish || !arena.zones) return;

  const clear = (x: number, z: number) => !arena.doors.some(({ rect: [x0, z0, x1, z1] }) => x >= x0 - 2 && x <= x1 + 2 && z >= z0 - 2 && z <= z1 + 2)
    && !arena.thresholds.some(({ spawn, inner }) => x >= Math.min(spawn[0], inner[0]) - 2 && x <= Math.max(spawn[0], inner[0]) + 2
      && z >= Math.min(spawn[1], inner[1]) - 2 && z <= Math.max(spawn[1], inner[1]) + 2)
    && !arena.interactables.some(it => Math.hypot(x - it.x, z - it.z) <= it.radius + .8);

  for (const [index, zone] of arena.zones.entries()) {
    const pattern = details[zone.id as HordeRoomId];
    if (!pattern) continue;
    let best: { edge: Edge; start: number; width: number; score: number } | undefined;
    for (const edge of edges(zone)) {
      let start = edge.start + 1;
      for (let sample = start; sample < edge.end; sample++) {
        const [x, z] = wallPoint(edge, sample + .5, .5);
        if (sample < edge.end - 1 && !(zone.id === 'bw' && z < -21) && clear(x, z)
          && arena.grid.zoneAt(x, z) === index && arena.grid.solidAt(x, z) < .25
          && backingWallAt(...wallPoint(edge, sample + .5, -.5))) continue;
        // Leave space around every contiguous wall run so its end faces do
        // not touch a rail, opening or the outside corner of the room.
        const width = Math.min(pattern.width, sample - start - .36);
        const score = width + (edge.side === pattern.side ? 1.2 : 0);
        if (width >= 1.6 && (!best || score > best.score)) best = { edge, start: (sample + start - width) / 2, width, score };
        start = sample + 1;
      }
    }
    if (!best) continue;
    const { edge, start, width } = best;
    for (const [from, to, bottom, top, projection, accent] of pattern.parts) {
      const [x0, z0] = wallPoint(edge, start + (from + .5) * width, -.015);
      const [x1, z1] = wallPoint(edge, start + (to + .5) * width, projection);
      const { material, color } = finish[accent ? 1 : 0];
      mesh.box(Math.min(x0, x1), bottom, Math.min(z0, z1), Math.max(x0, x1), top, Math.max(z0, z1), color, material);
    }
  }
}
