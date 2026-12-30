import { describe, expect, it, vi } from 'vitest';
import { newProfile } from '../src/game/meta/save';
import { beginHordeRun, endHordeRun, acceptHordePickup, depositHordeItem } from '../src/game/meta/mode-inventory';
import { HordeTowerSim } from '../src/game/horde-tower';
import { createHordeFloorPurchaseHooks } from '../src/game/horde-floor-inventory';
import { makeFloorItem, floorOffers, floorSpecialty } from '../src/game/horde-floor-content';
import type { Item } from '../src/game/meta/loot';

const gear = (uid: string): Item => ({ uid, name: uid, owner: 'christian', slot: 'body', rarity: 'common', ilvl: 1, level: 0, rerolls: 0, affixes: [] });
function setup(rank = 1) {
  const profile = newProfile(71); profile.rank = rank;
  const starter = gear('equipped-start'); profile.stash.push(starter); profile.equipped.christian.body = starter.uid;
  const session = beginHordeRun(profile, 'christian', { runId: `floors-${rank}` });
  const saved = vi.fn();
  const sim = new HordeTowerSim({ hero: 'christian', seed: 71, startValor: 100000, floorPurchaseHooks: createHordeFloorPurchaseHooks(profile, session, saved) });
  sim.pack = session.items; sim.packMax = session.capacity; sim.floorState.clears = 1; sim.phase = 'intermission';
  sim.openDoor(sim.arena.doors.findIndex(d => d.id === 'gallery-gate'));
  const stock = sim.interactables.find(i => i.ref === 'stock')!;
  return { profile, session, sim, stock, saved };
}

describe('floor purchase integration with persisted bounded Horde carry', () => {
  it.each([{ rank: 1, capacity: 1000 }, { rank: 15, capacity: 1140 }, { rank: 30, capacity: 1290 }])('counts equipped gear and refuses full $capacity-slot carry without charging', ({ rank, capacity }) => {
    const { profile, session, sim, stock, saved } = setup(rank);
    expect(session.capacity).toBe(capacity); expect(session.items.map(it => it.uid)).toEqual(['equipped-start']);
    for (let i = 1; i < session.capacity; i++) expect(acceptHordePickup(profile, 'christian', gear(`carried-${i}`), session)).toBe(true);
    const before = sim.valor; sim.towerPrompt(stock)!.run();
    expect(sim.valor).toBe(before); expect(session.items).toHaveLength(capacity); expect(sim.floorState.claimed.has(stock.id)).toBe(false); expect(saved).not.toHaveBeenCalled();
    expect(depositHordeItem(profile, 'christian', 'carried-1', session.runId).ok).toBe(true);
    sim.towerPrompt(stock)!.run();
    expect(sim.valor).toBe(before - floorSpecialty(0).cost); expect(session.items).toHaveLength(capacity); expect(sim.pack).toBe(session.items);
    expect(session.items.filter(it => it.name === floorSpecialty(0).stock)).toHaveLength(1); expect(saved).toHaveBeenCalledTimes(1);
    expect(sim.floorState.claimed.has(stock.id)).toBe(true);
  });
  it('refuses a stale session after the same hero starts a different run', () => {
    const { profile, session, sim, stock } = setup(); endHordeRun(profile, 'christian', session.runId);
    beginHordeRun(profile, 'christian', { runId: 'new-run', withdraw: [] }); const before = sim.valor;
    sim.towerPrompt(stock)!.run(); expect(sim.valor).toBe(before); expect(sim.floorState.claimed.has(stock.id)).toBe(false);
  });
  it('does not redirect another hero or another profile into this carry', () => {
    const { profile, session } = setup(), item = makeFloorItem(floorOffers(0)[0], 'natalie');
    const hooks = createHordeFloorPurchaseHooks(profile, session), request = { floor: 0, id: 'offer', cost: 100, hero: 'natalie' as const };
    expect(hooks.canReceiveItem!(request)).not.toBe(true); expect(hooks.receiveItem!(item, request)).toBe(false);
    const wrong = createHordeFloorPurchaseHooks(newProfile(93), session);
    expect(wrong.receiveItem!(gear('wrong'), { ...request, hero: 'christian' })).toBe(false); expect(session.items).toHaveLength(1);
  });
  it('keeps an inserted purchase charged/claimed if a later persistence observer throws', () => {
    const { profile, session, sim } = setup();
    sim.floorPurchaseHooks = createHordeFloorPurchaseHooks(profile, session, () => { throw new Error('save unavailable'); }); const before = sim.valor;
    expect(sim.purchaseFloorOffer('offer:0:gallery')).toBe(true); expect(sim.valor).toBe(before - floorSpecialty(0).cost);
    expect(session.items).toHaveLength(2); expect(sim.floorState.claimed.has('floor-stock')).toBe(true);
    expect(sim.events.some(e => e.t === 'message' && e.text.includes('persistence needs retry'))).toBe(true);
  });
  it('never charges training Valor for an inventory addition the inventory API rejects', () => {
    const profile = newProfile(), session = beginHordeRun(profile, 'christian', { training: true });
    const hooks = createHordeFloorPurchaseHooks(profile, session);
    expect(hooks.canReceiveItem!({ floor: 0, id: 'stock', cost: 1400, hero: 'christian' })).not.toBe(true);
  });
  it('rolls back central pickup rejection without manufacturing free ground stock', () => {
    const { sim, stock } = setup(); sim.floorPurchaseHooks = {}; sim.packMax = Infinity;
    sim.onInventoryPickup = vi.fn(() => 'full' as const); const before = sim.valor;
    for (let i = 0; i < 3; i++) sim.towerPrompt(stock)!.run();
    expect(sim.valor).toBe(before); expect(sim.world.query('pickup')).toHaveLength(0);
    expect(sim.floorState.claimed.has(stock.id)).toBe(false); expect(sim.pack).toHaveLength(1);
  });
  it('uses the central accepted result once with the captured primary profile', () => {
    const { profile, session, sim, stock } = setup(); sim.floorPurchaseHooks = {}; sim.primaryProfileId = profile.profileId;
    sim.onInventoryPickup = vi.fn((item, owner) => {
      expect(owner.profileId).toBe(profile.profileId);
      return acceptHordePickup(profile, owner.hero, item, session) ? 'accepted' : 'full';
    });
    const before = sim.valor; sim.towerPrompt(stock)!.run();
    expect(sim.valor).toBe(before - floorSpecialty(0).cost); expect(session.items).toHaveLength(2); expect(sim.onInventoryPickup).toHaveBeenCalledTimes(1);
  });
  it('routes ordinary floor enemy loot through the captured P2 central recipient rather than a fallback', () => {
    const { sim } = setup(); sim.onInventoryPickup = vi.fn(() => 'full' as const); sim.onLootDrop = vi.fn(() => true);
    vi.spyOn(sim.lootRng, 'chance').mockReturnValue(true);
    const enemy = sim.spawnEnemy('orc_grunt', 0, -12), owner = { hero: 'natalie' as const, companion: 0, profileId: 'departed-p2-profile' };
    sim.damageOwners.set(enemy, owner); sim.killEnemy(enemy, 'melee', 'light');
    expect(sim.onInventoryPickup).toHaveBeenCalledTimes(1); expect(sim.onInventoryPickup).toHaveBeenCalledWith(expect.objectContaining({ owner: 'natalie' }), owner);
    expect(sim.onLootDrop).not.toHaveBeenCalled();
    expect(sim.world.get(sim.world.query('pickup').find(e => sim.world.get(e, 'pickup')!.kind === 'gear')!, 'pickup')!.owner).toEqual(owner);
  });
});
