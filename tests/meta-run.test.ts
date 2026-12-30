// M2 in-run integration: skill trees / Wardens' Arts gates, loadout → Sim mods, drops into the Pack.
import { describe, it, expect } from 'vitest';
import { Sim } from '../src/game/sim';
import { emptyCommand } from '../src/game/types';
import { newProfile } from '../src/game/meta/save';
import { SKILL_NODES, nodesFor, canBuy, canBuyArt, respecCost, ARTS } from '../src/game/meta/skills';
import { simOptionsFor, runMods } from '../src/game/meta/loadout';
import { rollItem } from '../src/game/meta/loot';
import { Rng } from '../src/engine/math';
describe('skill trees', () => {
  it('3 branches × 3/3/2/2 nodes + 3 capstones per hero; ~60+ Marks for a full tree', () => {
    for (const h of ['christian', 'wayward', 'natalie'] as const) {
      const ns = nodesFor(h); expect(ns.length).toBe(3 * 10 + 3);
      for (let b = 0; b < 3; b++) expect([1, 2, 3, 4].map(t => ns.filter(n => n.branch === b && n.tier === t).length)).toEqual([3, 3, 2, 2]);
      const total = ns.filter(n => n.tier < 5).reduce((a, n) => a + n.cost, 0) + 5; expect(total).toBeGreaterThanOrEqual(55); expect(total).toBeLessThanOrEqual(70);
    }
    expect(new Set(SKILL_NODES.map(n => n.id)).size).toBe(SKILL_NODES.length);
  });
  it('gates tiers by Hero Mastery, branch order and one capstone', () => {
    const t1 = 'christian_b0t1n0', t2 = 'christian_b0t2n0';
    expect(canBuy('christian', [], t1, 1, 5).ok).toBe(false); expect(canBuy('christian', [], t1, 2, 5).ok).toBe(true);
    expect(canBuy('christian', [], t2, 8, 5).why).toMatch(/Tier 1/); expect(canBuy('christian', [t1], t2, 4, 5).why).toMatch(/Mastery 5/); expect(canBuy('christian', [t1], t2, 8, 5).ok).toBe(true);
    expect(canBuy('christian', [t1], t2, 8, 1).ok).toBe(false);
    const own = ['christian_b0t1n0', 'christian_b0t2n0', 'christian_b0t3n0', 'christian_b0t4n0', 'christian_cap0'];
    expect(canBuy('christian', own, 'christian_cap1', 40, 9).why).toBe('one capstone');
    expect(canBuyArt([], 'art_gun2', 8, 9999).ok).toBe(false); expect(canBuyArt(['art_gun1'], 'art_gun2', 8, 9999).ok).toBe(true); expect(respecCost(0)).toBe(0); expect(respecCost(2)).toBe(1000);
  });
});
describe('loadout → sim', () => {
  it('equipped gear, nodes and arts become persistent mods and flags', () => {
    const p = newProfile(); const it = rollItem(new Rng(1), 30, { min: 'rare', slot: 'hands' }); p.stash.push(it); p.equipped.christian.hands = it.uid;
    p.heroes.christian.nodes = ['christian_b0t1n0', 'christian_b0t3n0']; p.arts = ['art_parry1', 'art_gun1'];
    const gunnery = ARTS.find(art => art.id === 'art_gun1')!.mods.gunnery;
    const { mods, flags } = runMods(p, 'christian'); expect(mods.meleeDmg).toBeGreaterThanOrEqual(0.05); expect(flags).toContain('christian_last_stand'); expect(mods.parryMs).toBeGreaterThanOrEqual(10); expect(mods.gunnery).toBe(gunnery);
    p.heroes.christian.attributes = { hp: 2, magic: 1, damage: 3, speed: 1 }; const sim = new Sim({ hero: 'christian', seed: 3, ...simOptionsFor(p, 'christian') }); expect(sim.opts.skills).toContain('christian_last_stand'); expect(sim.opts.persistentBonus.gunnery).toBe(gunnery);
    expect(sim.playerActor.maxHp).toBeGreaterThan(new Sim({ hero: 'christian', seed: 3 }).playerActor.maxHp); expect(sim.player.focusMax).toBe(110); expect(sim.player.speedMul).toBeCloseTo(1.04);
  });
  it('hp and damage mods change the run; elites and the boss fill the Pack', () => {
    const a = new Sim({ hero: 'wayward', seed: 5 }), b = new Sim({ hero: 'wayward', seed: 5, persistentBonus: { hpMul: 1.5, dmgMul: 2 } });
    expect(b.playerActor.maxHp).toBe(Math.round(a.playerActor.maxHp * 1.5));
    const s = new Sim({ hero: 'natalie', seed: 8, rank: 1 }); s.skipIntermission(); for (let i = 0; i < 120; i++) s.step(1 / 60, emptyCommand());
    const e = s.aliveEnemies()[0]; const en = s.world.get(e, 'enemy')!; (en as any).def = { ...en.def, id: 'masked_eight' };
    s.killEnemy(e, 'melee', 'heavy'); expect(s.pack.length).toBe(1); expect(['rare', 'epic', 'legendary']).toContain(s.pack[0].rarity);
    s.packMax = 1; s.bankLoot(rollItem(new Rng(2), 10)); expect(s.pack.length).toBe(1); expect(s.salvaged).toBe(1);
  });
});
