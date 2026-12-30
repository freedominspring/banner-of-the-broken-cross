import type { Entity } from '../engine/ecs';
import { dist2 } from '../engine/math';
import type { Item } from './meta/loot';
import type { Sim } from './sim';
import type { Pickup, Player, RewardOwner } from './types';

export type HordeLootAction = 'salvage' | { swapUid: string };
export type HordeLootChoice = { item: Item; owner: RewardOwner; resolve: (action: HordeLootAction) => boolean };
const full = new WeakSet<Pickup>();
const reach = 2;

export function markFullHordeLoot(pickup: Pickup, value: boolean) {
  if (value) full.add(pickup);
  else full.delete(pickup);
}

function ownedGroundLoot(sim: Sim, collector: Player, e: Entity) {
  if (sim.arena.hordeStair || sim.phase === 'over' || !sim.onFullLootChoice || !sim.resolveFullLoot) return;
  const pickup = sim.world.get(e, 'pickup');
  const item = pickup?.item, owner = pickup?.owner;
  if (!pickup || !item || !owner || !full.has(pickup) || owner.hero !== collector.hero) return;
  if (collector === sim.player) {
    if (owner.profileId && owner.profileId !== sim.primaryProfileId) return;
  } else {
    const guest = sim.companions.find(c => c.human && c.state === 'active' && c.nativeCaster === collector && c.rewardProfile);
    if (!guest || owner.profileId !== guest.rewardProfile) return;
  }
  const actor = sim.world.get(collector.e, 'actor'), at = sim.world.get(collector.e, 'tf'), ground = sim.world.get(e, 'tf');
  if (!actor || actor.dead || actor.hp <= 0 || !at || !ground || Math.abs(at.y - ground.y) > 1.6) return;
  const d2 = dist2(at.x, at.z, ground.x, ground.z);
  if (d2 > reach * reach) return;
  return { e, item, owner, pickup, d2 };
}

export function nearestFullHordeLoot(sim: Sim, collector: Player = sim.player) {
  if (!sim.onFullLootChoice || !sim.resolveFullLoot) return;
  let closest: ReturnType<typeof ownedGroundLoot>;
  for (const e of sim.world.query('pickup')) {
    const found = ownedGroundLoot(sim, collector, e);
    if (found && (!closest || found.d2 < closest.d2)) closest = found;
  }
  return closest;
}

export function requestFullHordeLoot(sim: Sim, collector: Player, e: Entity) {
  const chosen = ownedGroundLoot(sim, collector, e);
  if (!chosen) return false;
  sim.onFullLootChoice!({
    item: chosen.item,
    owner: { ...chosen.owner },
    resolve(action) {
      const current = ownedGroundLoot(sim, collector, e);
      if (!current || current.pickup !== chosen.pickup || current.item !== chosen.item) return false;
      if (!sim.resolveFullLoot?.(current.item, current.owner, action)) return false;
      full.delete(current.pickup);
      sim.world.remove(e, 'pickup');
      sim.world.destroy(e);
      return true;
    },
  });
  return true;
}
