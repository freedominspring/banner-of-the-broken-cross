import { Grid } from '../engine/grid';
import type { Arena, Light, Mat, Prop, Zone } from './map';
import { MISSION_TWO_PLANS, buildMissionTwoCell, type MissionTwoCellId } from './mission-two-world';
import { MISSION_THREE_PLANS, buildMissionThreeCell, type MissionThreeCellId } from './mission-three-world';

export type CampaignCellId = 'tavern' | 'alley' | 'camp-barracks' | 'hillside' | 'council' | 'ontario' | 'basement' | 'dream-room' | 'storm' | MissionTwoCellId | MissionThreeCellId;
type Rect = [number, number, number, number];
type CellPlan = { name: string; bounds: Rect; spawn: [number, number]; floor: Mat; color: [number, number, number]; areas: [string, Rect][]; landmarks: [string, number, number][] };

/** Separate allocations, not offsets into a combined world. Legacy story marks
 * retain their coordinates so dialogue, encounters and character blocking survive. */
export const CAMPAIGN_CELLS: Record<CampaignCellId, CellPlan> = {
  ...MISSION_THREE_PLANS,
  ...Object.fromEntries(Object.entries(MISSION_TWO_PLANS).map(([id, plan]) => [id, { ...plan, bounds: [...plan.bounds], spawn: [...plan.spawn], color: [...plan.color], areas: plan.areas.map(([name, rect]) => [name, [...rect]]), landmarks: plan.landmarks.map(mark => [...mark]) }])) as Record<MissionTwoCellId, CellPlan>,
  'dream-room': { name: 'Christian’s Room · The Rising Water', bounds: [-7, 108, 7, 119], spawn: [0, 113.5], floor: 2, color: [0.36, 0.29, 0.22], areas: [['The sealed dream room', [-5, 110, 5, 116]]], landmarks: [['The seeping window', 4, 113.5]] },
  storm: { name: 'The Storm of the Worlds', bounds: [-84, -48, 84, 132], spawn: [0, -8], floor: 8, color: [0.12, 0.29, 0.38], areas: [['The shoreless passage', [-80, -44, 80, 128]]], landmarks: [['The first lightning gate', 0, 24], ['The island-sized serpent', -12, 52], ['The opening beyond the waves', 0, 94]] },
  tavern: { name: 'The Crooked Crown Tavern', bounds: [-54, -24, 54, 78], spawn: [0, 3], floor: 2, color: [0.5, 0.32, 0.18],
    areas: [['Great room', [-19, -15, 19, 15]], ['Kitchen and pantry', [-34, -14, -19, 15]], ['Carters’ side room', [19, -14, 34, 15]], ['Rain courtyard', [-34, 15, 34, 40]], ['Stable lane', [-46, 40, 46, 54]], ['Walled rain garden', [-46, 54, 46, 68]]],
    landmarks: [['Kitchen hearth', -28, 5], ['Covered well', 0, 27], ['Stable court', 25, 30]] },
  alley: { name: 'London · Wall Lane and River Quay', bounds: [-56, 14, 56, 118], spawn: [-5, 40], floor: 1, color: [0.36, 0.41, 0.45],
    areas: [['Wall lane', [-16, 24, 16, 56]], ['Workshop court', [-32, 30, -16, 58]], ['Shuttered market', [16, 24, 32, 58]], ['River quay', [-32, 56, 32, 80]], ['Canal approach', [-46, 80, 46, 94]], ['Lantern yard', [-46, 94, 46, 108]]],
    landmarks: [['Workshop court', -25, 49], ['River landing', 23, 69], ['City-wall arch', 0, 58]] },
  'camp-barracks': { name: 'Ontario · Barracks Compound', bounds: [-52, 96, 52, 176], spawn: [0, 113.5], floor: 13, color: [0.38, 0.31, 0.22],
    areas: [['Barracks row', [-30, 102, 30, 118]], ['Inspection square', [-30, 118, 30, 138]], ['Rail marshalling court', [-42, 138, 42, 166]]],
    landmarks: [['Wash-house', -23, 125], ['Inspection square', 0, 128], ['Furnace overlook', 23, 125]] },
  hillside: { name: 'The Hillside Above the Sea', bounds: [-88, 168, 88, 280], spawn: [0, 196], floor: 11, color: [0.42, 0.62, 0.32],
    areas: [['Lower meadow', [-48, 180, 48, 202]], ['Gathering hillside', [-48, 202, 48, 220]], ['Coastal overlook', [-48, 220, 48, 240]], ['Western olive walk', [-78, 180, -48, 242]], ['Eastern listening terraces', [48, 184, 78, 242]], ['High coastal path', [-78, 240, 78, 266]]],
    landmarks: [['Olive grove', -31, 193], ['Eastern flower meadow', 32, 212], ['Sea overlook', 0, 231]] },
  council: { name: 'The Council of 1010 · Hall and Cloisters', bounds: [-60, 48, 60, 140], spawn: [0, 88], floor: 7, color: [0.61, 0.56, 0.43],
    areas: [['Council chamber', [-18, 67, 18, 94]], ['Western map gallery', [-36, 60, -18, 99]], ['Eastern cloister', [18, 60, 36, 99]], ['Arrival hall', [-18, 52, 18, 67]], ['Processional court', [-36, 94, 36, 104]], ['Archive court', [-50, 104, 50, 130]]],
    landmarks: [['Western map gallery', -28, 85], ['Cloister garden', 28, 85], ['Arrival hall', 0, 58]] },
  ontario: { name: 'Ontario · Furnace and Monument Works', bounds: [-68, 94, 68, 202], spawn: [0, 120], floor: 13, color: [0.43, 0.34, 0.23],
    areas: [['Monument yard', [-24, 108, 24, 142]], ['Rail depot', [-46, 108, -24, 158]], ['Furnace road', [24, 108, 46, 158]], ['Stone-cutters’ yard', [-24, 142, 24, 164]], ['Western rail spur', [-60, 108, -46, 164]], ['Pumping yard', [-56, 164, 56, 192]]],
    landmarks: [['Rail depot', -34, 143], ['Coal road', 35, 143], ['Stone-cutters’ yard', 0, 154]] },
  basement: { name: 'New York · Sorting Annex, Street and Hidden Basement', bounds: [-54, 130, 54, 250], spawn: [-10, 225], floor: 12, color: [0.42, 0.43, 0.4],
    areas: [['Reading room', [-19, 150, 19, 178]], ['Boiler room', [-38, 142, -19, 190]], ['Old store rooms', [19, 142, 38, 190]], ['Drainage passage', [-19, 136, 19, 150]], ['Street stair landing', [-19, 178, 19, 196]], ['Ruined checkpoint street', [-42, 196, 42, 212]], ['Pulp sorting annex', [-42, 212, 42, 240]]],
    landmarks: [['Boiler room', -29, 180], ['Old store rooms', 25, 180], ['Drainage passage', 0, 142]] },
};

export function hillsideHeight(_x: number, z: number) {
  const t = Math.max(0, Math.min(1, (z - 196) / 11));
  const descent = Math.max(0, Math.min(1, (z - 220) / 20));
  return 4.38 * t * t * (3 - 2 * t) - 2.3 * descent * descent * (3 - 2 * descent);
}

export function buildCampaignCell(id: CampaignCellId): Arena {
  if (id.startsWith('m3-')) return buildMissionThreeCell(id as MissionThreeCellId);
  if (id.startsWith('m2-')) return buildMissionTwoCell(id as MissionTwoCellId);
  const plan = CAMPAIGN_CELLS[id];
  if (!plan) throw new Error(`Unknown campaign cell: ${id}`);
  const [x0, z0, x1, z1] = plan.bounds;
  const grid = new Grid(x0, z0, x1 - x0, z1 - z0);
  const zones: Zone[] = plan.areas.map(([name, rect], index) => ({ id: index ? `${id}-${index}` : id, name, rect, floor: plan.floor, theme: name, light: plan.color }));
  zones.forEach((zone, index) => grid.fill(...zone.rect, i => { grid.solid[i] = 0; grid.navCost[i] = 1; grid.zone[i] = index; }));
  const props: Prop[] = [], lights: Light[] = [];
  const prop = (rect: Rect, h: number, mat: Mat = 2, color?: [number, number, number], solid = true, y0 = 0) => props.push({ rect, h, mat, color, solid, y0 });
  const lamp = (x: number, z: number, color: [number, number, number] = [1, 0.69, 0.35], radius = 13, y = 3) => lights.push({ x, y, z, color, radius, flicker: 0.08 });
  // Walls are authored masonry/timber. Openings are at least two full collision
  // cells wide; decorative overhead lintels never fill the navigation grid.
  if (id === 'dream-room') {
    // These are real walls, including a closed door. Only this dream copy is
    // sealed; Christian's ordinary barracks doorway remains fully traversable.
    prop([-6, 109, -5, 117], 4, 2); prop([5, 109, 6, 117], 4, 2);
    prop([-5, 109, 5, 110], 4, 2); prop([-5, 116, 5, 117], 4, 2);
    prop([-4.8, 110.4, -2.6, 112.4], 0.55); prop([-1.1, 110.4, 1.1, 111.4], 0.7);
    lamp(0, 113, [0.68, 0.7, 0.83], 12, 3.5);
  } else if (id === 'tavern') {
    prop([-19, -15, 19, -14], 6, 12); prop([-19, 14, -3, 15], 5, 12); prop([3, 14, 19, 15], 5, 12);
    for (const x of [-19, 18]) { prop([x, -14, x + 1, -4], 5, 12); prop([x, 4, x + 1, 14], 5, 12); }
    for (const x of [-34, 33]) prop([x, -14, x + 1, 40], 5, 12);
    prop([-34, -15, -19, -14], 5, 12); prop([19, -15, 34, -14], 5, 12); prop([-34, 39, -5, 40], 2, 1); prop([5, 39, 34, 40], 2, 1);
    for (const [x, z] of [[-6, -7], [6, -7], [-6, 7], [6, 7]]) prop([x - 2, z - 1, x + 2, z + 1], 0.9);
    prop([-4, -11, 4, -9], 1.35); prop([-18, -4, -13, -1], 1.3); prop([12, 9, 17, 13], 3.2, 1);
    prop([-33, -10, -29, -2], 1.1); prop([27, -10, 32, -7], 1.2); prop([21, 7, 29, 9], 0.8);
    prop([-2, 29, 2, 33], 1.0, 1); prop([20, 32, 30, 37], 1.1);
    for (const [x, z] of [[0, 0], [-14, -10], [14, -10], [-26, 4], [26, 4], [0, 25]]) lamp(x, z);
  } else if (id === 'alley') {
    prop([-16, 24, -15, 38], 6, 1); prop([-16, 48, -15, 56], 6, 1);
    prop([15, 24, 16, 34], 6, 1); prop([15, 44, 16, 56], 6, 1);
    prop([-32, 30, -31, 80], 8, 1); prop([31, 24, 32, 80], 6, 12);
    prop([-31, 30, -20, 33], 2); prop([22, 26, 30, 30], 2); prop([21, 49, 29, 53], 1.2);
    prop([-31, 55, -4, 57], 7, 1); prop([4, 55, 31, 57], 7, 1); prop([-4, 55, 4, 57], 1, 1, undefined, false, 6);
    prop([-32, 79, -5, 80], 1, 1); prop([5, 79, 32, 80], 1, 1); prop([-26, 65, -21, 70], 1.1); prop([18, 74, 28, 78], 1.1);
    for (const [x, z] of [[-13, 36], [13, 46], [-25, 48], [0, 58], [22, 68]]) lamp(x, z, [0.85, 0.72, 0.46], 15);
  } else if (id === 'camp-barracks') {
    prop([-6, 109, -5, 117], 3.3); prop([5, 109, 6, 112], 3.3); prop([5, 112, 6, 115], 1.05); prop([5, 115, 6, 117], 3.3);
    prop([-5, 109, 5, 110], 3.3); prop([-5, 116, -1, 117], 3.3); prop([1, 116, 5, 117], 3.3);
    prop([-4.8, 110.5, -2.5, 112.8], 0.55); prop([2.5, 110.5, 4.8, 112.8], 0.55);
    prop([-1.2, 111, 1.2, 112], 0.7); // v0.6.5 doorway clearance remains intact
    prop([-1, 116, 1, 117], 0.18, 2, undefined, false, 2.7);
    prop([-29, 103, -17, 116], 4); prop([17, 103, 29, 116], 4);
    prop([-28, 129, -19, 136], 3, 12); prop([19, 129, 28, 136], 4.5, 1);
    prop([7, 111, 11, 112], 0.7); prop([-30, 137, -5, 138], 2, 4); prop([5, 137, 30, 138], 2, 4);
    lamp(0, 113, [1, 0.65, 0.35], 11, 2.6); lamp(15, 126, [1, 0.3, 0.08], 22, 5); lamp(-22, 123, [0.63, 0.7, 0.73], 13);
  } else if (id === 'council') {
    for (const x of [-18, 17]) { prop([x, 67, x + 1, 75], 7, 1); prop([x, 84, x + 1, 94], 7, 1); }
    prop([-18, 67, -4, 68], 7, 1); prop([4, 67, 18, 68], 7, 1);
    prop([-36, 60, -35, 104], 7, 1); prop([35, 60, 36, 104], 7, 1); prop([-36, 103, -5, 104], 5, 1); prop([5, 103, 36, 104], 5, 1);
    prop([-18, 52, 18, 53], 6, 1); prop([-12, 77, 12, 80], 1.15); prop([-1, 78, 1, 79], 1.9, 4);
    for (const x of [-11, -3, 5, 11]) prop([x - 1, 72, x + 1, 74], 0.8);
    prop([-33, 65, -28, 70], 1.2); prop([25, 65, 31, 70], 0.7, 1);
    for (const [x, z] of [[0, 86], [-13, 72], [13, 85], [-27, 84], [27, 84], [0, 59]]) lamp(x, z, [1, 0.84, 0.56], 18, 4.5);
  } else if (id === 'ontario') {
    prop([-4, 128, 4, 132], 4.2, 1); prop([13, 122, 19, 128], 6.6, 1);
    for (const x of [-7, 7]) for (const z of [127, 135]) prop([x - 0.4, z - 0.4, x + 0.4, z + 0.4], 7.5);
    prop([-43, 113, -32, 120], 3); prop([-44, 152, -28, 157], 2.5); prop([29, 114, 42, 122], 3.5, 1);
    prop([30, 152, 43, 157], 2, 1); prop([-18, 147, -11, 153], 2, 1); prop([11, 151, 18, 157], 2.5, 1);
    prop([-46, 108, -45, 134], 2.5, 4); prop([-46, 144, -45, 158], 2.5, 4); prop([45, 108, 46, 158], 2.5, 4); prop([-24, 163, -5, 164], 2.5, 4); prop([5, 163, 24, 164], 2.5, 4);
    for (const [x, z] of [[15, 122], [35, 132], [-34, 134], [0, 150]]) lamp(x, z, [1, 0.39, 0.12], 24, 5);
  } else if (id === 'basement') {
    for (const x of [-19, 18]) { prop([x, 150, x + 1, 157], 5, 12); prop([x, 169, x + 1, 178], 5, 12); }
    prop([-38, 142, -37, 190], 5, 1); prop([37, 142, 38, 190], 5, 1); prop([-19, 136, 19, 137], 4, 12); prop([-19, 195, -4, 196], 5, 12); prop([4, 195, 19, 196], 5, 12);
    prop([-8, 160, 8, 162], 0.85); prop([-13, 167, -9, 170], 1.3, 1); prop([9, 168, 14, 171], 1.5, 1);
    for (const x of [-16.5, -11, 11, 16.5]) for (const z of [154, 173.5]) prop([x - 0.5, z - 0.5, x + 0.5, z + 0.5], 4.8, 1);
    prop([-35, 147, -29, 158], 3, 4); prop([27, 146, 35, 153], 1.5); prop([28, 180, 35, 186], 1.5);
    lamp(0, 165, [0.85, 0.78, 0.54], 18, 3.3); lamp(-28, 171, [0.38, 0.55, 0.66], 19); lamp(28, 170, [0.53, 0.65, 0.61], 16); lamp(0, 184, [0.38, 0.52, 0.65], 14);
  }
  // Larger loops have their own readable cover and landmarks. Solid set pieces
  // are entered here as well as rendered, so the map never promises a false exit.
  if (id === 'tavern') {
    prop([-38, 48, -31, 53], 1.2); prop([29, 47, 39, 51], 1.4); prop([-10, 60, 10, 62], 0.6, 1);
    lamp(0, 44); lamp(18, 57); lamp(-30, 57);
  } else if (id === 'alley') {
    prop([-9, 87, 9, 89], 1.3); prop([27, 94, 37, 99], 2); prop([-40, 102, -34, 106], 1.4);
    lamp(-28, 96, [0.9, 0.72, 0.45], 20); lamp(25, 86, [0.8, 0.73, 0.55], 20);
  } else if (id === 'camp-barracks') {
    prop([-36, 148, -25, 154], 3, 4); prop([30, 143, 37, 149], 1.2); prop([-8, 159, 8, 164], 1);
    lamp(22, 152, [0.8, 0.38, 0.17], 23); lamp(-22, 144, [0.6, 0.63, 0.64], 20);
  } else if (id === 'council') {
    prop([-41, 113, -31, 116], 1.1); prop([31, 113, 41, 116], 1.1); prop([-6, 121, 6, 124], 0.6, 1);
    lamp(-25, 119, [1, 0.84, 0.56], 26, 4); lamp(25, 119, [1, 0.84, 0.56], 26, 4);
  } else if (id === 'ontario') {
    prop([35, 169, 44, 177], 3.5, 4); prop([-40, 175, -28, 181], 2, 1); prop([-57, 113, -49, 119], 2);
    lamp(30, 181, [0.71, 0.7, 0.52], 23); lamp(-50, 143, [1, 0.45, 0.14], 23);
  } else if (id === 'basement') {
    prop([-36, 232, -18, 235], 1.05, 4); prop([13, 217, 34, 221], 1.2, 4); prop([-8, 205, 8, 207], 2.2, 1);
    prop([-39, 216, -33, 225], 2.6, 4); prop([30, 198, 38, 205], 3, 12);
    lamp(-25, 226, [0.55, 0.67, 0.68], 21); lamp(23, 227, [1, 0.24, 0.15], 20);
    for (const [x, z] of [[-27, 212], [25, 175], [-26, 175]]) lamp(x, z, [0.35, 0.69, 0.86], 12, 2.8);
  }
  // Only authored props enter collision. There is no library grid, shelving,
  // lower gallery or neighbouring story location in this cell.
  for (const p of props) if (p.solid !== false) grid.fill(...p.rect, i => { grid.solid[i] = Math.max(grid.solid[i], p.h + (p.y0 ?? 0)); grid.navCost[i] = 0; });
  return { grid, zones, props, lights, doors: [], thresholds: [], interactables: [], startZone: id, startPos: [...plan.spawn], startYaw: id === 'tavern' || id === 'council' ? Math.PI : 0, backdrop: 'none', campaignTheme: 'mission-one', campaignCell: id, terrainHeight: id === 'hillside' ? hillsideHeight : undefined, bossZone: id };
}
