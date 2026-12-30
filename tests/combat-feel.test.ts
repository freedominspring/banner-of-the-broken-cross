import { describe, expect, it } from 'vitest';
import { CommandLatch } from '../src/game/command-latch';
import { meleeDefenseReady, meleeDurationMs, meleePhases } from '../src/game/combat-timing';
import { applyCompanionLoadout, compActor, compTf, spawnCompanions, stepCompanions } from '../src/game/companions';
import { HEROES } from '../src/game/data/heroes';
import { stepRanged } from '../src/game/guns';
import { newProfile } from '../src/game/meta/save';
import { giveWeapon, modeSwitching, stepPlayer } from '../src/game/player';
import { Sim } from '../src/game/sim';
import { emptyCommand } from '../src/game/types';

const DT = 1 / 60;

function readySim(speed = 0) {
  const sim = new Sim({ hero: 'christian', seed: 19, heroAttributes: { hp: 0, magic: 0, damage: 0, speed } });
  sim.round = 2;
  sim.phase = 'combat';
  return sim;
}

function gunFixture(id: string) {
  const sim = readySim();
  const p = sim.player;
  expect(giveWeapon(sim, p, id)).toBe(true);
  p.mode = p.lastRanged = 'gun';
  p.swapT = 0;
  const gun = p.spoils[p.gunSlot]!.gun!;
  const tick = (command = emptyCommand()) => {
    sim.time += DT;
    modeSwitching(sim, p, command, DT);
    stepRanged(sim, p, DT, command);
  };
  return { sim, p, gun, tick };
}

describe('fixed-tick combat input', () => {
  it.each([60, 120, 144])('delivers one short tap after skipped ticks at %s Hz', hz => {
    const latch = new CommandLatch();
    let presses = 0;
    for (let frame = 0; frame < 20; frame++) {
      const now = frame / hz;
      const command = { ...emptyCommand(), light: frame === 0 };
      latch.capture(command, now, 'host:melee');
      expect(command.light).toBe(false);
      if (now >= 0.065) {
        latch.deliver(command, now);
        presses += Number(command.light);
      }
    }
    expect(presses).toBe(1);
  });

  it('drops stale inputs and inputs from a previous context', () => {
    const latch = new CommandLatch();
    const delivered = emptyCommand();
    latch.capture({ ...emptyCommand(), firePress: true }, 0, 'guest:gun');
    latch.deliver(delivered, 0.16);
    expect(delivered.firePress).toBe(false);
    latch.capture({ ...emptyCommand(), firePress: true }, 1, 'guest:gun');
    latch.capture(emptyCommand(), 1.02, 'guest:melee');
    latch.deliver(delivered, 1.03);
    expect(delivered.firePress).toBe(false);
    latch.capture({ ...emptyCommand(), light: true }, 2, 'guest:melee');
    latch.capture({ ...emptyCommand(), heavyPress: true }, 2.01, 'guest:melee');
    latch.deliver(delivered, 2.02);
    expect(delivered.light).toBe(false);
    expect(delivered.heavyPress).toBe(true);
  });
});

describe('Agility and contact timing', () => {
  it('scales startup and recovery, keeps active frames, and caps the benefit at six points', () => {
    const slash = HEROES.christian.lights[0], overhead = HEROES.christian.heavy;
    expect(meleeDurationMs(slash, 0)).toBe(420);
    expect(meleeDurationMs(slash, 5)).toBe(372);
    expect(meleeDurationMs(overhead, 0)).toBe(920);
    expect(meleeDurationMs(overhead, 5)).toBe(832);
    expect(meleePhases(slash, 5).a).toBe(slash.active);
    expect(meleePhases(overhead, 30)).toEqual(meleePhases(overhead, 6));
    const timing = meleePhases(slash, 5);
    expect(meleeDefenseReady(timing.s + timing.a + 0.01, timing, true)).toBe(true);
    expect(meleeDefenseReady(timing.s + timing.a + 0.01, timing, false)).toBe(false);
  });

  it('uses the trained timing for both human controllers and their strike cues', () => {
    const sim = readySim(5);
    spawnCompanions(sim, [{ hero: 'christian', level: 6, human: true }]);
    const guest = sim.companions[0], profile = newProfile();
    profile.heroes.christian.attributes.speed = 5;
    expect(applyCompanionLoadout(sim, guest, profile)).toBe(true);
    const attack = { ...emptyCommand(), light: true };
    stepPlayer(sim, DT, attack);
    stepCompanions(sim, DT, emptyCommand(), attack);
    const timing = meleePhases(HEROES.christian.lights[0], 5);
    expect(sim.player.attackPhases).toEqual(timing);
    expect(guest.swingMotion).toMatchObject({ duration: timing.s + timing.a + timing.r, startup: timing.s, active: timing.a, recovery: timing.r });
    expect(sim.drain().filter(event => event.t === 'swing')).toHaveLength(0);
    while (sim.player.t + DT < timing.s) {
      stepPlayer(sim, DT, emptyCommand());
      stepCompanions(sim, DT, emptyCommand(), emptyCommand());
    }
    expect(sim.drain().filter(event => event.t === 'swing')).toHaveLength(0);
    stepPlayer(sim, DT, emptyCommand());
    stepCompanions(sim, DT, emptyCommand(), emptyCommand());
    expect(sim.drain().filter(event => event.t === 'swing')).toHaveLength(2);
  });

  it('uses one local impact pause and keeps the other human moving', () => {
    const sim = readySim();
    spawnCompanions(sim, [{ hero: 'natalie', level: 1, human: true }]);
    const guest = sim.companions[0], transform = compTf(sim, guest);
    const e = sim.spawnEnemy('orc_grunt', sim.playerTf.x, sim.playerTf.z + 1);
    sim.world.flush();
    sim.damageEnemy(e, 8, { source: 'melee', impactPause: 0.04 });
    expect(sim.hitstop).toBe(0);
    expect(sim.playerActor.hitstop).toBeCloseTo(0.04);
    expect(sim.world.get(e, 'actor')!.hitstop).toBeCloseTo(0.04);
    expect(compActor(sim, guest).hitstop).toBe(0);
    const before = transform.z;
    stepCompanions(sim, DT, emptyCommand(), { ...emptyCommand(), moveY: 1 });
    expect(transform.z).toBeGreaterThan(before);
    sim.impactPauseEnabled = false;
    sim.damageEnemy(e, 8, { source: 'melee', companion: guest.slot, impactPause: 0.05 });
    expect(compActor(sim, guest).hitstop).toBe(0);
  });
});

describe('firearm readiness', () => {
  it('buffers one released semi-auto trigger through a short swap and late reload', () => {
    const { p, gun, tick } = gunFixture('service_pistol');
    const ammo = gun.mag;
    p.swapT = .07;
    tick({ ...emptyCommand(), firePress: true });
    expect(gun.mag).toBe(ammo);
    for (let i = 0; i < 8; i++) tick();
    expect(gun.mag).toBe(ammo - 1);

    gun.cooldown = 0;
    gun.reloadT = .06;
    gun.reloadDur = 1;
    gun.magIn = true;
    tick({ ...emptyCommand(), firePress: true, fireHeld: true });
    for (let i = 0; i < 25; i++) tick({ ...emptyCommand(), fireHeld: true });
    expect(gun.mag).toBe(ammo - 2);
  });

  it('expires a released trigger during long reload and respects sprint-to-fire', () => {
    const { gun, tick } = gunFixture('service_pistol');
    const ammo = gun.mag;
    gun.reloadT = .4;
    gun.reloadDur = 1;
    gun.magIn = true;
    tick({ ...emptyCommand(), firePress: true });
    for (let i = 0; i < 28; i++) tick();
    expect(gun.mag).toBe(ammo);

    tick({ ...emptyCommand(), sprint: true, moveY: 1 });
    tick({ ...emptyCommand(), sprint: true, moveY: 1, firePress: true });
    expect(gun.mag).toBe(ammo);
    for (let i = 0; i < 7; i++) tick({ ...emptyCommand(), sprint: true, moveY: 1 });
    expect(gun.mag).toBe(ammo - 1);
  });

  it('sustains automatic fire at the authored rate until release', () => {
    const { gun, sim, tick } = gunFixture('ration_smg');
    const ammo = gun.mag;
    tick({ ...emptyCommand(), firePress: true, fireHeld: true });
    const frames = 48;
    for (let i = 1; i < frames; i++) tick({ ...emptyCommand(), fireHeld: true });
    const interval = 60 / gun.def.gun!.rpm;
    expect(ammo - gun.mag).toBe(1 + Math.floor((frames - 1) * DT / interval + 1e-6));
    const lastShot = gun.lastShot;
    for (let i = 0; i < 20; i++) tick();
    expect(gun.lastShot).toBe(lastShot);
    expect(sim.time).toBeGreaterThan(lastShot);
  });

  it('continues the guest carbine burst along the guest’s aim', () => {
    const sim = readySim(), profile = newProfile();
    spawnCompanions(sim, [{ hero: 'christian', level: 1, human: true }]);
    const c = sim.companions[0];
    expect(applyCompanionLoadout(sim, c, profile)).toBe(true);
    const caster = c.nativeCaster!;
    expect(giveWeapon(sim, caster, 'magisterium_carbine')).toBe(true);
    caster.mode = caster.lastRanged = 'gun'; caster.swapT = 0;
    for (let i = 0; i < 24; i++) {
      sim.time += DT;
      stepCompanions(sim, DT, emptyCommand(), { ...emptyCommand(), device: 'pad', camYaw: Math.PI / 2, aim: true, firePress: i === 0 });
    }
    const shots = sim.drain().filter(event => event.t === 'shot');
    expect(shots).toHaveLength(3);
    expect(shots.every(shot => shot.companionSlot === c.slot && shot.ex > shot.ox && Math.abs(shot.ez - shot.oz) < shot.ex - shot.ox)).toBe(true);
  });
});

describe('private hit and kill feedback', () => {
  it('keeps direct, delayed, and AI credit associated with the real human owner', () => {
    const sim = readySim();
    spawnCompanions(sim, [{ hero: 'natalie', level: 1, human: true }, { hero: 'wayward', level: 1 }]);
    const [guest, ai] = sim.companions;
    guest.rewardProfile = 'active-guest';
    const spawn = () => {
      const e = sim.spawnEnemy('orc_grunt', sim.playerTf.x, sim.playerTf.z + 2);
      sim.world.flush();
      return e;
    };
    sim.damageEnemy(spawn(), 10, { source: 'gun' });
    const hit = sim.drain().find(event => event.t === 'hit');
    expect(hit?.feedback).toEqual({ actor: sim.player.e, seat: 'primary' });

    const delayed = spawn();
    sim.applyBurn(delayed, 1, 10000, sim.rewardOwner(guest.hero, guest.slot, 'active-guest'));
    sim.stepStatus(1);
    const kill = sim.drain().find(event => event.t === 'enemyDeath');
    expect(kill?.feedback).toEqual({ actor: guest.e, seat: 'guest' });

    for (const [slot, profileId] of [[ai.slot, undefined], [guest.slot, 'departed-guest']] as const) {
      sim.damageEnemy(spawn(), 10000, { source: 'magic', companion: slot, profileId });
      const events = sim.drain().filter(event => event.t === 'hit' || event.t === 'enemyDeath');
      expect(events).toHaveLength(2);
      expect(events.every(event => !event.feedback)).toBe(true);
    }
  });
});
