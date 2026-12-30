import { describe,it,expect } from 'vitest';
import { DynamicMeshCache,HordeHazardMeshCache,dynamicGeometryKey } from '../src/game/render/dynamic-cache';
import { buildTowerFloor,setTowerStairAccess } from '../src/game/horde-tower-map';
describe('Horde visual cache preserves open stairs without continuous full-door uploads',()=>{
 it('invalidates structural geometry when a floor is purchased even with unchanged interactables',()=>{
  const arena=buildTowerFloor(0,42), unlocked=new Set([0]);setTowerStairAccess(arena,unlocked);
  const cache=new DynamicMeshCache(), before=cache.get(arena),key=dynamicGeometryKey(arena);
  unlocked.add(1);expect(dynamicGeometryKey(arena)).not.toBe(key);expect(cache.get(arena)).not.toBe(before);
 });
 it('retains the same immutable hazard buffer for eight-Hz intervals and paused time',()=>{
  const arena=buildTowerFloor(1,42),base=new Float32Array(33),cache=new HordeHazardMeshCache();
  const first=cache.get(arena,base,1);expect(cache.get(arena,base,1.05)).toBe(first);expect(cache.get(arena,base,1)).toBe(first);
  const next=cache.get(arena,base,1.2);expect(next).not.toBe(first);expect(next.length).toBeGreaterThan(base.length);
  expect([...base]).toEqual(Array(33).fill(0));expect([...next.slice(0,33)]).toEqual([...base]);
 });
});
