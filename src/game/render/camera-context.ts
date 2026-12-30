import type { Entity } from '../../engine/ecs';
import { DT } from '../../engine/loop';
import type { Grid } from '../../engine/grid';
import type { ObjectiveGuidance } from '../objectives';
import type { Sim } from '../sim';
import type { Transform } from '../types';
import type { FollowCameraContext } from './camera';

export function gameplayCameraContext(sim: Sim, actor: Transform, grid: Grid, guidance: ObjectiveGuidance | null,
  constrained: boolean, owner: number, lockTarget: Entity, basePitch?: number): FollowCameraContext {
  const cell = grid.cellAt(actor.x, actor.z);
  const inDoor = cell >= 0 && grid.tag[cell] >= 0;
  const context: FollowCameraContext = {
    velocity: [(actor.x - actor.px) / DT, (actor.z - actor.pz) / DT],
    constrained: constrained || inDoor,
    basePitch,
  };
  if (constrained) return context;
  let pressure = 0, weight = 0, x = 0, z = 0;
  for (const id of sim.enemiesNear(actor.x, actor.z, 12)) {
    const enemy = sim.world.get(id, 'enemy')!, at = sim.world.get(id, 'tf')!;
    if (enemy.state === 'emerge' || enemy.state === 'breach' || Math.abs(at.y - actor.y) > 2.2) continue;
    const distance = Math.hypot(at.x - actor.x, at.z - actor.z);
    if (distance >= 12 || !grid.los(actor.x, actor.z, at.x, at.z, 1.35)) continue;
    const immediate = enemy.state === 'windup' || enemy.state === 'strike' || enemy.state === 'aim';
    const nearby = Math.max(0, 1 - distance / 13) * ((enemy.tgt ?? -1) === owner ? 1 : .65);
    const priority = nearby * (id === lockTarget ? 3 : immediate ? 1.8 : 1);
    pressure += nearby * (immediate ? 1.25 : 1);
    weight += priority; x += at.x * priority; z += at.z * priority;
  }
  context.pressure = Math.min(1, pressure / 2.4);
  if (weight > 0) context.interest = [x / weight, z / weight];
  else if (guidance && !guidance.blocked && !guidance.objective.reached && guidance.objective.target?.kind !== 'enemy') {
    const next = guidance.route[1];
    if (next && grid.los(actor.x, actor.z, next.x, next.z, 1.35)) context.interest = [next.x, next.z];
  }
  return context;
}
