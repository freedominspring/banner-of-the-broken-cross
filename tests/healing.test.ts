import { describe, expect, it, vi } from 'vitest';
import type { AudioEngine } from '../src/engine/audio';
import { AudioDirector } from '../src/game/audio-director';
import { HEALING_REPEAT, HEALING_WINDUP, healingFraction, healingRank, healingResource } from '../src/game/healing';
import { joinCoopCompanion, applyCompanionLoadout, compActor } from '../src/game/companions';
import { GameplayInventory } from '../src/game/meta/gameplay-inventory';
import { migrate, exportProfile, importProfile, newProfile, type Profile } from '../src/game/meta/save';
import { Sim } from '../src/game/sim';
import { emptyCommand, type PlayerCommand } from '../src/game/types';
import { RadialMenu, weaponSlices } from '../src/game/ui/radial';
import { spellHudReadout } from '../src/game/ui/spell-hud';
import { CommandLatch } from '../src/game/command-latch';

const DT = 1 / 60;
const input = (data: Partial<PlayerCommand> = {}): PlayerCommand => ({ ...emptyCommand(), ...data });

function game(hero: 'christian' | 'natalie' = 'christian', save?: (profile: Profile) => void) {
  const profile = newProfile(), inventory = new GameplayInventory({ profile, hero, save: save ?? (() => {}) });
  const sim = new Sim({ hero, ...inventory.options(), demo: false });
  inventory.bind(sim);
  sim.player.resGain = 0;
  sim.phaseT = 120;
  return { profile, inventory, sim };
}

function advance(sim: Sim, seconds: number, primary = input(), guest = input()) {
  for (let step = 0; step < Math.ceil(seconds / DT); step++) sim.step(DT, primary, guest);
}

function healingCues(sim: Sim) {
  const play = vi.fn<(id: string) => void>();
  const director = new AudioDirector({ volumeOverride: {}, play } as unknown as AudioEngine);
  return () => {
    for (const event of sim.drain()) if (event.t === 'cast') director.handle(event, sim);
    return play.mock.calls.map(([id]) => id);
  };
}

describe('innate, paid Healing', () => {
  it('gives old profiles the independent school and latches a wheel choice through a display-only frame', () => {
    const profile = migrate({ heroes: { christian: { level: 15, xp: 20, marks: 7 } } });
    expect(profile.heroes.christian).toMatchObject({ level: 15, xp: 20, marks: 7, healingXp: 0 });
    expect(profile.heroes.natalie.healingXp).toBe(0);
    const { sim } = game();
    const wheel = new RadialMenu('weapon', weaponSlices(sim.player));
    wheel.begin(weaponSlices(sim.player));
    expect(wheel.slices).toContainEqual({ id: 'magic', label: 'Destruction', enabled: true });
    expect(wheel.slices).toContainEqual({ id: 'healing', label: 'Healing', enabled: true });
    wheel.feed(0, 0, [-.87, -.5]);
    const choice = wheel.end();
    expect(choice).toBe('healing');
    const latch = new CommandLatch(), eventual = input();
    latch.capture(input({ radialPick: choice }), 1, 'P1');
    latch.capture(eventual, 1.01, 'P1');
    latch.deliver(eventual, 1.02);
    expect(eventual.radialPick).toBe('healing');
    sim.step(DT, eventual);
    expect(sim.player.mode).toBe('magic');
    expect(sim.player.magicSelection).toBe('healing');
    expect(spellHudReadout({ player: sim.player, loadout: sim.opts.combatLoadout, level: 1, arcana: 0 }, sim.time, 'alternate').id).toBe('christian:alternate');
  });

  it('commits the controller, trains at full health, and only spends or saves on completion', () => {
    const saved: string[] = [], { sim, profile } = game('christian', profile => saved.push(exportProfile(profile)));
    sim.step(DT, input({ radialPick: 'healing' })); advance(sim, .17);
    const cues = healingCues(sim);
    const health = sim.playerActor.maxHp, focus = sim.player.focus;
    const from = [sim.playerTf.x, sim.playerTf.z];
    sim.step(DT, input({ firePress: true }));
    expect(sim.player.state).toBe('ability');
    advance(sim, .23, input({ moveY: 1, fireHeld: true }));
    expect([sim.playerTf.x, sim.playerTf.z]).toEqual(from);
    expect(sim.player.focus).toBe(focus);
    expect(profile.heroes.christian.healingXp).toBe(0);
    expect(cues()).toEqual([]);
    advance(sim, HEALING_WINDUP, input({ fireHeld: true }));
    expect(cues()).toEqual(['magic.cast.healing']);
    expect(sim.player.focus).toBe(focus - 20);
    expect(sim.playerActor.hp).toBe(health);
    expect(profile.heroes.christian.healingXp).toBe(1);
    expect(importProfile(saved.at(-1)!)?.heroes.christian.healingXp).toBe(1);
    expect(profile.heroes.christian.xp).toBe(0);
  });

  it('keeps the repeat and resource limits even in Natalie’s free destruction ultimate', () => {
    const { sim, profile } = game('natalie');
    sim.step(DT, input({ radialPick: 'healing' })); advance(sim, .17);
    sim.player.ultT = 15; sim.player.radiance = 65;
    sim.playerActor.hp = Math.round(sim.playerActor.maxHp * .3);
    const hp = sim.playerActor.hp, max = sim.playerActor.maxHp;
    sim.step(DT, input({ firePress: true }));
    advance(sim, HEALING_WINDUP + .05, input({ firePress: true, fireHeld: true }));
    expect(Math.round(sim.playerActor.hp - hp)).toBe(Math.round(max * .10));
    expect(sim.player.radiance).toBe(30);
    advance(sim, HEALING_REPEAT + 1, input({ firePress: true, fireHeld: true }));
    expect(sim.player.radiance).toBe(30);
    expect(profile.heroes.natalie.healingXp).toBe(1);
    expect(Math.round(sim.playerActor.hp - hp)).toBe(Math.round(max * .10));
    expect(healingFraction(99)).toBeCloseTo(.18);
    expect(healingFraction(1_000_000)).toBeCloseTo(.18);
    expect(healingRank(3)).toBe(2);
  });

  it('interrupts without payment on damage or a failed save and keeps the timed rank benefit', () => {
    let fail = false;
    const { sim, profile } = game('christian', () => { if (fail) throw Error('write unavailable'); });
    const cues = healingCues(sim);
    sim.step(DT, input({ radialPick: 'healing' })); advance(sim, .17);
    const focus = sim.player.focus;
    sim.step(DT, input({ firePress: true }));
    const { x, z } = sim.playerTf;
    sim.hitPlayer(null, 12, { fromX: x, fromZ: z + 1, unblockable: true });
    expect(sim.player.healingStarted).toBeUndefined();
    advance(sim, HEALING_REPEAT + .1);
    const hp = sim.playerActor.hp;
    expect(sim.player.focus).toBe(focus);
    fail = true;
    sim.step(DT, input({ firePress: true })); advance(sim, HEALING_WINDUP + .1);
    expect(sim.playerActor.hp).toBeCloseTo(hp, 1);
    expect(sim.player.focus).toBe(focus);
    expect(profile.heroes.christian.healingXp).toBe(0);
    expect(healingFraction(8)).toBeGreaterThan(healingFraction(0));
    expect(cues()).toEqual([]);
  });

  it('charges P2 alone using P2 Radiance, heals P2, and saves only the living guest character', () => {
    const saved = new Map<string, string>(), { sim, profile: host, inventory } = game('christian', profile => saved.set(profile.profileId, exportProfile(profile)));
    const cues = healingCues(sim);
    const guest = inventory.registerPlayer(newProfile(), 'natalie');
    guest.heroes.natalie.healingXp = 8;
    const companion = joinCoopCompanion(sim, { hero: 'natalie', level: 1 }, undefined, guest.profileId)!;
    applyCompanionLoadout(sim, companion, guest);
    const caster = companion.nativeCaster!;
    caster.resGain = 0;
    const a = compActor(sim, companion), focus = sim.player.focus, radiance = caster.radiance;
    a.hp = Math.round(a.maxHp * .45);
    const hp = a.hp;
    sim.playerActor.hp -= 20;
    const hostHp = sim.playerActor.hp;
    sim.step(DT, input(), input({ device: 'pad', radialPick: 'healing' })); advance(sim, .17);
    sim.step(DT, input(), input({ device: 'pad', firePress: true }));
    advance(sim, HEALING_WINDUP + .1);
    expect(Math.round(a.hp - hp)).toBe(Math.round(a.maxHp * healingFraction(8)));
    expect(caster.radiance).toBe(radiance - healingResource('natalie').cost);
    expect(sim.player.focus).toBe(focus);
    expect(sim.playerActor.hp).toBeCloseTo(hostHp, 1);
    expect(host.heroes.christian.healingXp).toBe(0);
    expect(guest.heroes.natalie.healingXp).toBe(9);
    expect(cues()).toEqual(['magic.cast.healing']);
    expect(importProfile(saved.get(guest.profileId)!)?.heroes.natalie.healingXp).toBe(9);
  });
});
