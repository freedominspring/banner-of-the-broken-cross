// Consumable belt (§22.2: keys 3/4/5/6; §22.3: D-pad → tap cycles, D-pad ↓ uses). Four slots, one kind each.
// Sources: the run starts with a small kit; health pickups at full health become a Healing Draught; the
// War-Spoil racks restock one charge of each between rounds (see interact.ts / sim.ts).
export type ConsumableId = 'draught' | 'water' | 'salt' | 'ember_flask';
export interface ConsumableDef { id: ConsumableId; name: string; desc: string; max: number; start: number }
export const CONSUMABLES: Record<ConsumableId, ConsumableDef> = {
  draught: { id: 'draught', name: 'Healing Draught', desc: 'Restores 35% health over 2s', max: 3, start: 2 },
  water: { id: 'water', name: 'Water Pail', desc: 'Carried water. Hold Interact at a Cultist rite circle to douse it; using it throws it to quench fire around you', max: 1, start: 0 },
  salt: { id: 'salt', name: 'Salt of Witness', desc: 'Reveals bindings and Echoes within 10m for 6s', max: 2, start: 1 },
  ember_flask: { id: 'ember_flask', name: 'Ember Flask', desc: 'Thrown: a 3m patch of fire for 4s', max: 2, start: 1 },
};
export const BELT_ORDER: ConsumableId[] = ['draught', 'water', 'salt', 'ember_flask'];
export interface BeltSlot { id: ConsumableId; n: number }
export const newBelt = (): BeltSlot[] => BELT_ORDER.map(id => ({ id, n: CONSUMABLES[id].start }));
