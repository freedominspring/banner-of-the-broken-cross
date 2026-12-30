import { describe, expect, it } from 'vitest';
import { HordeTowerSim } from '../src/game/horde-tower';
import { emptyCommand } from '../src/game/types';

describe('Horde personal Valor', () => {
  it('conserves starting and team awards and records direct gains only for their owner', () => {
    const sim = new HordeTowerSim({ hero: 'christian', startValor: 501, companions: [{ hero: 'edmund', level: 9 }, { hero: 'natalie', level: 9, human: true }] });
    const [ai, guest] = sim.companions;
    guest.rewardProfile = 'guest-test';
    const aiOwner = sim.rewardOwner(ai.hero, ai.slot, null);
    const guestOwner = sim.rewardOwner(guest.hero, guest.slot, guest.rewardProfile);
    expect(sim.valor + sim.valorFor(aiOwner) + sim.valorFor(sim.rewardOwner(guest.hero, guest.slot, null))).toBe(501);
    expect(sim.valorFor(guestOwner)).toBe(0);
    const gains = new Map<string, number>();
    sim.onHordeValor = (amount, owner) => { const key = sim.valorPool(owner); gains.set(key, (gains.get(key) ?? 0) + amount); };
    const hostBefore = sim.valor, aiBefore = sim.valorFor(aiOwner);
    sim.addValor(300, 0, 0, 'kill', guestOwner);
    const guestGain = sim.valorFor(guestOwner);
    expect(guestGain).toBeGreaterThan(0);
    expect(gains.get('player:guest-test')).toBe(guestGain);
    expect(sim.valor).toBe(hostBefore);
    expect(sim.valorFor(aiOwner)).toBe(aiBefore);
    const totalBefore = sim.totalValor;
    sim.awardTeamValor(100, 0, 0);
    const net = [sim.valor - hostBefore, sim.valorFor(aiOwner) - aiBefore, sim.valorFor(guestOwner) - guestGain];
    expect(Math.max(...net) - Math.min(...net)).toBeLessThanOrEqual(1);
    expect(net.reduce((total, amount) => total + amount, 0)).toBe(sim.totalValor - totalBefore);
    expect(sim.spend(sim.valorFor(aiOwner) + 1, aiOwner)).toBe(false);
    const recorded = sim.totalValor;
    expect(sim.spend(20, aiOwner)).toBe(true);
    sim.refundValor(20, aiOwner);
    expect(sim.totalValor).toBe(recorded);
  });

  it('buys an AI training tier out of the companion wallet while the host keeps their balance', () => {
    const sim = new HordeTowerSim({ hero: 'christian', startValor: 2000, companions: [{ hero: 'edmund', level: 9 }] });
    sim.stats.roundsSurvived = 1;
    const [ai] = sim.companions;
    const owner = sim.rewardOwner(ai.hero, ai.slot, null);
    const vendor = sim.interactables.find(it => it.ref === 'vendor')!;
    Object.assign(sim.world.get(ai.e, 'tf')!, { x: vendor.x, z: vendor.z });
    const host = sim.valor, balance = sim.valorFor(owner);
    sim.step(1 / 60, emptyCommand());
    expect(ai.hordeTraining).toBe(1);
    expect(sim.valor).toBe(host);
    expect(sim.valorFor(owner)).toBe(balance - 675);
  });
});
