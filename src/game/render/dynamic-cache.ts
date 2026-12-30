import type { Arena } from '../map';
import { towerSceneFloors } from '../horde-tower-map';
import { buildDynamicMesh } from './world-mesh';
import { MeshBuilder } from '../../engine/render/mesh';
import { FLOOR_HEIGHT } from '../horde-tower-map';
import { towerFloorHazards } from './horde-tower';

/** Only structural visual state. Prices pulse in the shader, not rebuilt meshes.
 * Both visible physical storeys are included, so repairing P2's floor is immediate. */
export function dynamicGeometryKey(a: Arena) {
  return JSON.stringify([a.hordeStair?.from,a.hordeStair?.to,towerSceneFloors(a).map(f=>[
    f.hordeFloor,[...(f.hordeUnlocked ?? [])].sort((x,y)=>x-y),f.doors.map(d=>d.open),f.thresholds.map(t=>t.segments),
    f.interactables.map(i=>[i.id,i.active]),
  ])]);
}
export class DynamicMeshCache {
  private arena?: Arena; private key = ''; private data = new Float32Array();
  get(a: Arena) {
    const key=dynamicGeometryKey(a);
    if(this.arena!==a || this.key!==key){this.arena=a;this.key=key;this.data=buildDynamicMesh(a,0).toArray();}
    return this.data;
  }
}
/** Telegraphs update at 8 Hz; stable frames don't rebuild/re-upload all doors.
 * Damage timing remains authoritative in the simulation at its full tick rate. */
export class HordeHazardMeshCache {
  private base?: Float32Array; private stamp = -1; private data: Float32Array = new Float32Array();
  get(a: Arena, base: Float32Array, time: number) {
    const stamp = Math.floor(time * 8);
    if (this.base === base && this.stamp === stamp) return this.data;
    this.base = base; this.stamp = stamp;
    const hazards = new MeshBuilder();
    for (const floor of towerSceneFloors(a)) {
      const mesh = new MeshBuilder(); towerFloorHazards(mesh, floor, stamp / 8);
      for (let i = 1; i < mesh.data.length; i += 11) mesh.data[i] += floor.hordeFloor! * FLOOR_HEIGHT;
      for (const value of mesh.data) hazards.data.push(value);
    }
    if (!hazards.data.length) return this.data = base;
    this.data = new Float32Array(base.length + hazards.data.length);
    this.data.set(base); this.data.set(hazards.data, base.length); return this.data;
  }
}
