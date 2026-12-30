// Design doc v0.7 consistency fixes: Scouting Slip once per round, dousing rite circles with carried water,
// Wayward's Consumed timing, the Soul's Servants naming, consumable belt.
import { describe, it, expect } from 'vitest';
import { Sim } from '../src/game/sim';
import { emptyCommand } from '../src/game/types';
import { FACTIONS } from '../src/game/data/enemies';
import { CONSUMED_AFTER, CONSUMED_SENDBACKS } from '../src/game/player';
import { useConsumable } from '../src/game/belt';

const hold = (sim: Sim, secs: number) => { const c = emptyCommand(); c.interactHeld = true; c.interactPress = true; for (let t = 0; t < secs; t += 1 / 60) { sim.step(1 / 60, c); c.interactPress = false; } sim.step(1 / 60, emptyCommand()); };
const goTo = (sim: Sim, x: number, z: number) => { const t = sim.playerTf; t.x = (t as any).px = x; t.z = (t as any).pz = z; };

describe('v0.7 rules', () => {
  it('Scouting Slip: once per round', () => {
    const sim = new Sim({ hero: 'christian', seed: 3, startValor: 5000, godMode: true });
    sim.openDoor(sim.arena.doors.findIndex(d => d.id === 'd_pl'));
    const it = sim.interactables.find(i => i.kind === 'scouting')!; goTo(sim, it.x, it.z);
    const v0 = sim.valor; hold(sim, 0.8); expect(v0 - sim.valor).toBe(500);
    hold(sim, 0.8); expect(v0 - sim.valor).toBe(500);
    sim.round += 1; hold(sim, 0.8); expect(v0 - sim.valor).toBe(1000);
  });
  it('dousing a rite circle = hold Interact while carrying water', () => {
    const sim = new Sim({ hero: 'christian', seed: 3, godMode: true }); const t = sim.playerTf;
    sim.hazards.push({ kind: 'rite', x: t.x + 1, z: t.z, r: 3, life: 25, maxLife: 25, dps: 0, team: 1 });
    hold(sim, 0.8); expect(sim.hazards.some(h => h.kind === 'rite' && h.life > 0)).toBe(true); // no water: nothing
    sim.player.belt.find(b => b.id === 'water')!.n = 1; hold(sim, 0.8);
    expect(sim.hazards.some(h => h.kind === 'rite' && h.life > 0)).toBe(false);
    expect(sim.player.belt.find(b => b.id === 'water')!.n).toBe(0);
  });
  it('Wayward: Consumed after 5 s at max Wrath', () => {
    expect(CONSUMED_AFTER).toBe(5); const sim = new Sim({ hero: 'wayward', seed: 3, godMode: true }); sim.player.wrathPts = 100;
    for (let t = 0; t < 4.8; t += 1 / 60) sim.step(1 / 60, emptyCommand()); expect(sim.player.consumed).toBe(false);
    for (let t = 0; t < 0.4; t += 1 / 60) sim.step(1 / 60, emptyCommand()); expect(sim.player.consumed).toBe(true);
  });
  it('Wayward: Consumed after 3 Send Backs within 10 s (not when spread out)', () => {
    expect(CONSUMED_SENDBACKS).toBe(3);
    const a = new Sim({ hero: 'wayward', seed: 3, godMode: true }); a.player.sendBacks = [a.time - 9, a.time - 4, a.time]; a.step(1 / 60, emptyCommand()); expect(a.player.consumed).toBe(true);
    const b = new Sim({ hero: 'wayward', seed: 3, godMode: true }); b.time = 30; b.player.sendBacks = [b.time - 12, b.time - 4, b.time]; b.step(1 / 60, emptyCommand()); expect(b.player.consumed).toBe(false);
  });
  it("servants are the Soul's Servants, answering the Ship-wrecked Soul", () => {
    expect(FACTIONS.servant.name).toBe("the Soul's Servants"); expect(FACTIONS.servant.answers).toBe('the Ship-wrecked Soul');
    expect(JSON.stringify(FACTIONS)).not.toMatch(/Paimon/);
  });
  it('consumable belt: four slots, draught heals over time', () => {
    const sim = new Sim({ hero: 'natalie', seed: 3, godMode: true }); expect(sim.player.belt.length).toBe(4);
    const a = sim.playerActor; a.hp = a.maxHp * 0.5; expect(useConsumable(sim, sim.player, 0)).toBe(true);
    for (let t = 0; t < 2.2; t += 1 / 60) sim.step(1 / 60, emptyCommand()); expect(a.hp).toBeGreaterThan(a.maxHp * 0.8);
  });
});

import { rateRun } from '../src/game/ui/results';
describe('results rating', () => {
  const base = { reason: 'dead', hero: 'christian', rounds: 0, kills: 0, meleeKills: 0, gunKills: 0, magicKills: 0, finishers: 0, perfectParries: 0, bestCombo: 0, accuracy: 0, valor: 0, dmgDealt: 0, dmgTaken: 0, tierTime: [0, 0, 0, 0] };
  it('grades a fresh death D and a strong run S', () => {
    expect(rateRun(base).letter).toBe('D');
    expect(rateRun({ ...base, rounds: 10, kills: 180, finishers: 20, perfectParries: 15, bestCombo: 40, accuracy: 70, tierTime: [10, 10, 40, 40], reason: 'extracted' }).letter).toBe('S');
    const mid = rateRun({ ...base, rounds: 5, kills: 60, bestCombo: 12, accuracy: 50, tierTime: [50, 30, 10, 0] }).letter; expect(['B', 'C']).toContain(mid);
  });
});
