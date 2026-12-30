import { describe, expect, it } from 'vitest';
import { muzzle, stepRanged } from '../src/game/guns';
import { createHordeFloorPurchaseHooks } from '../src/game/horde-floor-inventory';
import { hordeInteractionDisplay } from '../src/game/horde-prices';
import { HordeTowerSim } from '../src/game/horde-tower';
import { stepInteract } from '../src/game/interact';
import { campaignGoods } from '../src/game/meta/character-inventory';
import { simOptionsFor } from '../src/game/meta/loadout';
import type { Item } from '../src/game/meta/loot';
import { beginHordeRun } from '../src/game/meta/mode-inventory';
import { newProfile } from '../src/game/meta/save';
import { ARTS } from '../src/game/meta/skills';
import { giveWeapon } from '../src/game/player';
import { artShopPreview, gearShopPreview, hasteReloadPreview, liveShopContext, rackPreview, temperPreview } from '../src/game/shop-previews';
import { Sim } from '../src/game/sim';
import { emptyCommand } from '../src/game/types';
import { WEAPONS } from '../src/game/data/weapons';
import type { Interactable } from '../src/game/map';

function ready(sim: Sim, id: string) {
  expect(giveWeapon(sim, sim.player, id)).toBe(true);
  sim.player.swapT = 0;
  return sim.player.spoils[sim.player.gunSlot]!;
}

const reload = { ...emptyCommand(), reload: true };

describe('practical shop comparisons', () => {
  it.each([[0, 2], [1, 1]])('matches reference pistol body shots at temper tier %s', (tier, shots) => {
    const sim = new Sim({ hero: 'wayward', seed: 73, heroAttributes: { hp: 0, damage: 1, magic: 0, speed: 0 }, persistentBonus: { gunDmg: .02, orcDmg: .02 } });
    sim.round = 12;
    const spoil = ready(sim, 'service_pistol');
    spoil.tier = spoil.gun!.tier = tier;
    const cmd = { ...emptyCommand(), aim: true, firePress: true };
    const [x, , z] = muzzle(sim, sim.player, cmd);
    const target = sim.spawnEnemy('orc_grunt', x, z + 5);
    sim.world.flush();
    const ctx = liveShopContext(sim);
    expect(temperPreview(ctx, { ...spoil, tier: 0 })).toContain('2 → 1 shots vs Round 12 Warden Orc Grunt (5 m, body)');
    for (let shot = 0; shot < shots; shot++) {
      expect(sim.world.get(target, 'actor')!.hp).toBeGreaterThan(0);
      sim.player.adsT = 1;
      spoil.gun!.cooldown = 0;
      spoil.gun!.bloom = 0;
      stepRanged(sim, sim.player, 0, cmd);
    }
    expect(sim.world.get(target, 'actor')!.hp).toBe(0);
  });

  it.each(['service_pistol', 'checkpoint_shotgun', 'arc_repeater'])('matches a full empty reload or manual vent for %s', id => {
    const sim = new Sim({ hero: 'wayward', rank: 17, persistentBonus: { gunnery: 8 } });
    sim.player.lamps.push('haste');
    const spoil = ready(sim, id), gun = spoil.gun!;
    gun.mag = 0;
    gun.heat = 80;
    const preview = rackPreview({ ...liveShopContext(sim), gun: undefined }, spoil.def);
    stepRanged(sim, sim.player, 0, reload);
    if (spoil.def.gun!.heat) {
      expect(preview).toContain('Manual vent ' + gun.overheat.toFixed(2) + 's');
      expect(preview).not.toContain('Empty reload');
    } else {
      let total = 0;
      while (gun.reloadT > 0) {
        total += gun.reloadT;
        stepRanged(sim, sim.player, gun.reloadT, emptyCommand());
      }
      expect(gun.mag).toBe(spoil.def.gun!.mag);
      expect(preview).toContain('Empty reload ' + (total + Math.max(0, gun.cooldown)).toFixed(2) + 's');
    }
    if (spoil.def.gun!.perShell) expect(preview).toContain('all pellets');
    const oil = rackPreview(liveShopContext(sim), WEAPONS.oil_flasks);
    expect(oil).toContain('Empty reload');
    expect(oil).not.toContain('Orc Grunt');
  });

  it('uses the same comparison by the rack and on the wall and hides it for ammo', () => {
    const sim = new HordeTowerSim({ hero: 'christian', rank: 8, startValor: 3000 });
    const at = sim.playerTf, point: Interactable = { id: 'qa-rack', kind: 'rack', ref: 'ration_smg', x: at.x, z: at.z, zone: 'bw', radius: 2 };
    sim.interactables = [point];
    const pistol = ready(sim, 'service_pistol');
    sim.player.lamps.length = 0;
    expect(hasteReloadPreview(liveShopContext(sim))).toContain(' → ');
    const comparison = rackPreview(liveShopContext(sim), WEAPONS.ration_smg);
    expect(comparison).toContain('Compared with ' + pistol.def.name);
    expect(comparison).toContain(' → ');
    expect(hordeInteractionDisplay(sim, point)!.description).toContain(comparison);
    stepInteract(sim, 0, emptyCommand());
    expect(sim.promptText).toContain(comparison);
    expect(sim.promptCost).toBe(WEAPONS.ration_smg.cost);
    const bought = ready(sim, 'ration_smg');
    bought.gun!.mag = 0;
    const refill = hordeInteractionDisplay(sim, point)!;
    expect(refill.description).toBe('Refill carried weapon ammunition');
    expect(refill.cost).toBe(WEAPONS.ration_smg.refill);
  });

  it('shows a forged boots downgrade even with an additive Wardens’ Art and keeps Campaign gear separate', () => {
    const profile = newProfile();
    const boots: Item = { uid: 'boots', name: 'Forged boots', owner: 'christian', slot: 'feet', rarity: 'rare', ilvl: 1, level: 5, rerolls: 0, affixes: [{ id: 'staminaMul', v: .2 }] };
    profile.stash.push(boots);
    profile.equipped.christian.feet = boots.uid;
    profile.arts.push('art_stamina');
    const session = beginHordeRun(profile, 'christian', { runId: 'shop-preview' });
    const sim = new HordeTowerSim({
      hero: 'christian', ...simOptionsFor(profile, 'christian', { mode: 'horde', runId: session.runId }),
      floorPurchaseHooks: createHordeFloorPurchaseHooks(profile, session),
    });
    const stock = sim.interactables.find(point => point.ref === 'offer:0:ek')!;
    const expected = 'Recover 50 stamina at rest 1.24s → 1.41s';
    expect(sim.towerPrompt(stock)!.text).toContain(expected);
    expect(hordeInteractionDisplay(sim, stock)!.description).toContain(expected);
    const campaignBoots = campaignGoods(3).find(good => good.id === 'crosswind-boots')!;
    expect(gearShopPreview(profile, 'christian', campaignBoots, { mode: 'campaign', point: { mission: 3, scene: 0, beat: 0 } })).toContain('1.54s → 1.44s');
    expect(boots.level).toBe(5);
    expect(profile.equipped.christian.feet).toBe(boots.uid);
  });

  it('labels the Gunnery fallback and omits owned Arts', () => {
    const profile = newProfile();
    profile.rank = 10;
    const gunnery = ARTS.find(art => art.id === 'art_gun1')!;
    expect(artShopPreview(profile, 'wayward', gunnery)).toMatch(/Reference Dominion Service Pistol · Empty reload [\d.]+s → [\d.]+s/);
    profile.arts.push(gunnery.id);
    expect(artShopPreview(profile, 'wayward', gunnery)).toBe('');
    const wind = ARTS.find(art => art.id === 'art_stamina')!;
    expect(artShopPreview(profile, 'wayward', wind)).toContain('1.67s → 1.54s');
  });
});
