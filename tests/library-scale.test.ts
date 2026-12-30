// The sea of shelves from the gameplay camera: towers of differing height with low gaps, chasm windows between
// decks, open rims, and a backdrop canyon that recedes past the arena on every side.
import { describe, it, expect } from 'vitest';
import { buildArena, MAP_BOUNDS } from '../src/game/map';
import { buildWorldMesh, lastWorldStats, towerH, LOW_SHELF, WALL_H } from '../src/game/render/world-mesh';
import { buildBackdrop, BACKDROP } from '../src/game/render/library-backdrop';
describe('library scale', () => {
  it('walls are towers of varied height, with low gaps above the gameplay wall', () => {
    buildWorldMesh(buildArena()); const st = { ...lastWorldStats };
    expect(st.chasmCells).toBeGreaterThanOrEqual(40); expect(st.railCells).toBeGreaterThan(250);
    expect(st.lowCells / st.tallCells).toBeGreaterThan(0.15); expect(LOW_SHELF).toBeGreaterThan(WALL_H);
    const hs = new Set<number>(); for (let x = -50; x < 56; x += 6) for (let z = -30; z < 76; z += 6) hs.add(towerH(x, z)); expect(hs.size).toBeGreaterThan(20);
    expect(Math.max(...hs)).toBeGreaterThan(100);
  });
  it('the backdrop canyon surrounds the arena and reaches far below and above', () => {
    const { stats } = buildBackdrop(); expect(stats.near).toBeGreaterThan(40); expect(stats.far).toBeGreaterThan(200); expect(stats.lanterns).toBeGreaterThan(100);
    expect(BACKDROP.bottom).toBeLessThan(-300); expect(BACKDROP.top).toBeGreaterThan(200); expect(BACKDROP.nearR).toBeGreaterThan(MAP_BOUNDS.w / 2);
  });
});
