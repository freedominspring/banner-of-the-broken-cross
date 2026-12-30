import { describe, expect, it, vi } from 'vitest';
import { applyCompanionLoadout, compActor, compTf, companionFinisherTarget, hitCompanion, reviveCompanion, spawnCompanions, stepCompanions } from '../src/game/companions';
import { CommandResolver, type InputView } from '../src/game/command';
import { defaultBindings, InputMapper, PAD } from '../src/engine/input/actions';
import { finisherGlyph, glyph } from '../src/engine/input/glyphs';
import { TouchInputState } from '../src/engine/input/mobile-input';
import { simOptionsFor } from '../src/game/meta/loadout';
import { WEAPONS } from '../src/game/data/weapons';
import { stepEnemies } from '../src/game/enemy';
import { castThread, handlingFor, spawnProj, stepRanged } from '../src/game/guns';
import { newProfile } from '../src/game/meta/save';
import { giveWeapon, stepPlayer } from '../src/game/player';
import { stepProjectiles } from '../src/game/projectiles';
import { Sim } from '../src/game/sim';
import { emptyCommand, type Player } from '../src/game/types';

function combat() {
  const sim = new Sim({ hero: 'christian', seed: 73 });
  sim.round = 2; sim.phase = 'combat';
  return sim;
}

function readyWeapon(sim: Sim, player: Player, id: string) {
  expect(giveWeapon(sim, player, id)).toBe(true);
  player.mode = player.lastRanged = 'gun'; player.swapT = player.fireCd = 0;
}

describe('combat investment and feedback', () => {
  it.each([false, true])('charges the same bounded and recorded Overload cost for charged=%s', charged => {
    for (const fraction of [1, 0.51, 0.45]) {
      const sim = new Sim({ hero: 'natalie', seed: 73 });
      const actor = sim.playerActor;
      actor.hp = actor.maxHp * fraction;
      sim.player.radiance = 145;
      const paid = Math.min(actor.maxHp * 0.02, Math.max(0, actor.hp - actor.maxHp * 0.5));
      const before = actor.hp;
      castThread(sim, sim.player, emptyCommand(), charged);
      expect(actor.hp).toBeCloseTo(before - paid);
      expect(sim.stats.selfDamage).toBeCloseTo(paid);
    }
  });

  it('records one shotgun trigger and retains all pellet visuals', () => {
    const sim = combat();
    readyWeapon(sim, sim.player, 'checkpoint_shotgun');
    stepRanged(sim, sim.player, 0, { ...emptyCommand(), firePress: true });
    const shots = sim.drain().filter(event => event.t === 'shot');
    expect(shots).toHaveLength(1);
    expect(shots[0].extraPellets).toHaveLength(7);
    expect(sim.stats.shots).toBe(1);
  });

  it('carries the authored bow head multiplier and handling into projectile damage', () => {
    const sim = combat();
    readyWeapon(sim, sim.player, 'great_bow');
    const handling = handlingFor(sim, sim.player, 'great_bow');
    stepRanged(sim, sim.player, 0, { ...emptyCommand(), firePress: true });
    const launchedId = sim.world.query('proj')[0];
    const launched = sim.world.get(launchedId, 'proj')!;
    expect(launched.headMult).toBeCloseTo(WEAPONS.great_bow.gun!.headMult + handling.weakBonus);
    sim.world.destroy(launchedId); sim.world.flush();

    const { x, z } = sim.playerTf;
    const target = sim.spawnEnemy('orc_grunt', x, z);
    const actor = sim.world.get(target, 'actor')!;
    actor.hp = actor.maxHp = 500;
    const enemy = sim.world.get(target, 'enemy')!;
    enemy.def = { ...enemy.def, armor: 0 };
    spawnProj(sim, [x, actor.height - 0.3, z], [0, 0, 1], 0, { kind: 'garrow', dmg: 70, headMult: 2.5 });
    sim.world.flush(); sim.rebuildHash(); stepProjectiles(sim, 0);
    expect(500 - actor.hp).toBeCloseTo(175);
  });

  it('applies Player 2 Agility and gun damage to their own body and shot', () => {
    function sample(agility: number, gunDmg: number) {
      const sim = combat();
      spawnCompanions(sim, [{ hero: 'wayward', level: 1, human: true }]);
      sim.world.flush();
      const companion = sim.companions[0];
      const profile = newProfile();
      profile.heroes.wayward.attributes.speed = agility;
      expect(applyCompanionLoadout(sim, companion, profile)).toBe(true);
      companion.combatOptions!.persistentBonus.gunDmg = gunDmg;
      const caster = companion.nativeCaster!;
      const body = compTf(sim, companion), oldZ = body.z;
      stepCompanions(sim, 1 / 60, emptyCommand(), { ...emptyCommand(), moveY: 1 });
      const distance = body.z - oldZ;
      readyWeapon(sim, caster, 'great_bow');
      stepCompanions(sim, 0, emptyCommand(), { ...emptyCommand(), firePress: true });
      const projectileId = sim.world.query('proj')[0];
      const projectile = sim.world.get(projectileId, 'proj')!;
      const shot = sim.drain().find(event => event.t === 'shot');
      expect(shot).toMatchObject({ companionSlot: companion.slot });
      expect(projectile.ownerProfile).toBe(profile.profileId);
      const flight = sim.world.get(projectileId, 'tf')!;
      const target = sim.spawnEnemy('orc_grunt', flight.x, flight.z);
      const actor = sim.world.get(target, 'actor')!;
      actor.hp = actor.maxHp = 1000; flight.y = 1;
      sim.world.flush(); sim.rebuildHash(); stepProjectiles(sim, 0);
      return { distance, damage: 1000 - actor.hp };
    }
    const base = sample(0, 0), improved = sample(10, 0.60);
    expect(base.distance).toBeGreaterThan(0);
    expect(improved.distance / base.distance).toBeCloseTo(1.4);
    expect(improved.damage / base.damage).toBeCloseTo(1.6);
  });

  it('gives P2 the same firearm modifier on a direct hitscan hit', () => {
    function bodyHit(bonus: number) {
      const sim = combat();
      spawnCompanions(sim, [{ hero: 'wayward', level: 1, human: true }]);
      sim.world.flush();
      const companion = sim.companions[0], body = compTf(sim, companion);
      applyCompanionLoadout(sim, companion, newProfile());
      companion.combatOptions!.persistentBonus.gunDmg = bonus;
      const caster = companion.nativeCaster!;
      readyWeapon(sim, caster, 'service_pistol'); caster.adsT = 1;
      const target = sim.spawnEnemy('orc_grunt', body.x - 0.35, body.z + 4);
      const actor = sim.world.get(target, 'actor')!;
      actor.hp = actor.maxHp = 1000;
      sim.world.flush(); sim.rebuildHash();
      stepCompanions(sim, 0, emptyCommand(), { ...emptyCommand(), aim: true, firePress: true });
      return 1000 - actor.hp;
    }
    const base = bodyHit(0);
    expect(base).toBeGreaterThan(0);
    expect(bodyHit(0.6)).toBeCloseTo(base * 1.6);
  });

  it('uses the same paid health, resource caps, run speed and faction damage for humans in both slots', () => {
    const profile = newProfile();
    profile.heroes.wayward.level = 9;
    profile.heroes.wayward.attributes = { hp: 4, magic: 5, damage: 6, speed: 7 };
    profile.arts.push('art_stamina');
    const options = simOptionsFor(profile, 'wayward');
    const host = new Sim({ hero: 'wayward', ...options, startRound: 4 });
    const sim = new Sim({ hero: 'christian', startRound: 4 });
    const companionSpec = { hero: 'wayward', level: 9, human: true } as const;
    spawnCompanions(sim, [companionSpec]);
    const c = sim.companions[0]; applyCompanionLoadout(sim, c, profile);
    expect(compActor(sim, c).maxHp).toBe(host.playerActor.maxHp);
    const caster = c.nativeCaster!;
    expect(caster.speedMul).toBe(host.player.speedMul);
    expect(caster.focusMax).toBe(host.player.focusMax);
    expect(caster.radianceMax).toBe(host.player.radianceMax);
    c.combatStamina = 20;
    stepCompanions(sim, 0.5, emptyCommand(), emptyCommand());
    expect(c.combatStamina).toBeCloseTo(20 + 15 * options.persistentBonus.staminaMul);

    Object.assign(host.opts.persistentBonus, { dmgMul: 1.1, orcDmg: 0.4, servantDmg: 0.2, meleeDmg: 0.25 });
    Object.assign(c.combatOptions!.persistentBonus, host.opts.persistentBonus);
    for (const id of ['orc_grunt', 'hooded_servant'] as const) {
      function landed(world: Sim, companion?: number) {
        const enemy = world.spawnEnemy(id, 0, 0);
        const actor = world.world.get(enemy, 'actor')!; actor.hp = actor.maxHp = 1000;
        world.damageEnemy(enemy, 40, { source: 'melee', companion });
        return 1000 - actor.hp;
      }
      const factionBonus = id === 'orc_grunt' ? 0.4 : 0.2;
      const expected = 40 * 1.3 * 1.1 * (1 + 0.25 + factionBonus);
      expect(landed(host)).toBeCloseTo(expected);
      expect(landed(sim, c.slot)).toBeCloseTo(expected);
    }
  });

  it('shows the tap or remapped binding used by the finisher instead of the general interact hint', () => {
    const bindings = defaultBindings();
    bindings.attackLight.pad = [{ type: 'padButton', index: PAD.Y }];
    bindings.interact.pad = [{ type: 'padButton', index: PAD.X }];
    bindings.interact.kbm = [{ type: 'key', code: 'KeyF' }];
    expect(finisherGlyph(bindings, 'touch')).toBe('Tap Interact');
    expect(glyph(bindings, 'interact', 'touch')).toBe('Hold Interact');
    expect(finisherGlyph(bindings, 'pad', 'xbox')).toBe('Y');
    expect(finisherGlyph(bindings, 'pad', 'playstation')).toBe('△');
    expect(finisherGlyph(bindings, 'kbm')).toBe('F');
  });

  it('executes a P1 finisher from one touch Interact tap', () => {
    const sim = combat(), t = sim.playerTf;
    const target = sim.spawnEnemy('orc_grunt', t.x, t.z + 1);
    const enemy = sim.world.get(target, 'enemy')!, actor = sim.world.get(target, 'actor')!;
    enemy.state = 'stagger'; enemy.ripostable = 1.4; actor.hp = 3;
    sim.world.flush(); sim.rebuildHash();
    const touch = new TouchInputState(), mapper = new InputMapper();
    touch.hold('interact', 1); touch.release(1);
    mapper.update({ keys: new Set(), mouseButtons: new Set(), mouseDx: 0, mouseDy: 0, wheel: 0, pad: null, kbmActivity: false, touch: touch.poll() }, 0);
    const command = new CommandResolver().resolve(mapper, { camYaw: 0, camPitch: 0, eye: [0, 1, 0], mode: 'melee', promptVisible: false, finisherAvailable: true, aiming: false, wheel: 0 }, 0);
    expect(command).toMatchObject({ device: 'touch', interactPress: true, light: false });
    stepPlayer(sim, 0, command);
    expect(actor.dead).toBe(true);
    expect(sim.drain()).toContainEqual(expect.objectContaining({ t: 'riposte' }));
  });

  it.each(['kbm', 'pad'] as const)('triggers an owned finisher from %s and pays paid recovery only to P2', device => {
    const sim = combat();
    const profile = newProfile(); profile.arts.push('art_finisher', 'art_revive');
    spawnCompanions(sim, [{ hero: 'wayward', level: 1, human: true }]);
    const c = sim.companions[0], t = compTf(sim, c); applyCompanionLoadout(sim, c, profile);
    Object.assign(c.combatOptions!.persistentBonus, { valorFinisher: 45, valorMul: 1.5 });
    Object.assign(sim.opts.persistentBonus, { finisherHeal: 0.5, valorFinisher: 500, valorMul: 2 });
    sim.playerActor.hp *= 0.4;
    const hostHp = sim.playerActor.hp, body = compActor(sim, c); body.hp *= 0.4;
    const target = sim.spawnEnemy('orc_grunt', t.x, t.z + 1);
    const enemy = sim.world.get(target, 'enemy')!, victim = sim.world.get(target, 'actor')!;
    enemy.state = 'stagger'; enemy.ripostable = 1.4; victim.hp = 3;
    sim.world.flush(); sim.rebuildHash();
    const input: InputView = { activeDevice: device, move: [0, 0], get: action => {
      const pressed = action === (device === 'pad' ? 'attackLight' : 'interact');
      return { pressed, held: pressed, released: false, value: Number(pressed), holdTime: 0, device };
    } };
    const finisherAvailable = companionFinisherTarget(sim, c) >= 0;
    expect(finisherAvailable).toBe(true);
    const command = new CommandResolver().resolve(input, { camYaw: 0, camPitch: 0, eye: [0, 1, 0], mode: 'melee', promptVisible: false, finisherAvailable, aiming: false, wheel: 0 }, 0);
    expect(command).toMatchObject({ interactPress: true, light: false });
    const valor = sim.valor;
    stepCompanions(sim, 0, emptyCommand(), command);
    expect(victim.dead).toBe(true);
    const paidFinisher = Math.round((130 + 45) * 1.5);
    const pressure = Math.round(10 * 1.5);
    expect(sim.valor - valor).toBe(paidFinisher + pressure);
    expect(body.hp / body.maxHp).toBeCloseTo(0.4 + 0.03 + 0.04);
    expect(sim.playerActor.hp).toBe(hostHp);
    expect(sim.stats.finishers).toBe(1); expect(sim.roundFinishers).toBe(1);
    const events = sim.drain();
    expect(events).toContainEqual(expect.objectContaining({ t: 'riposte', companionSlot: c.slot }));
    expect(events.filter(event => event.t === 'valor').map(event => event.amount)).toEqual([pressure, paidFinisher]);
    expect(companionFinisherTarget(sim, c)).toBe(-1);

    c.state = 'downed'; body.hp = 0;
    const afterFinisher = sim.valor;
    reviveCompanion(sim, c); reviveCompanion(sim, c);
    expect(sim.valor - afterFinisher).toBe(300);
  });

  it('supports P2 charging their equipped primary Thread and spends only their resources', () => {
    const sim = combat();
    spawnCompanions(sim, [{ hero: 'natalie', level: 1, human: true }]);
    sim.world.flush();
    const companion = sim.companions[0]; applyCompanionLoadout(sim, companion, newProfile());
    const caster = companion.nativeCaster!, a = compActor(sim, companion), before = a.hp;
    caster.radiance = 145;
    stepCompanions(sim, 0.61, emptyCommand(), { ...emptyCommand(), firePress: true, fireHeld: true });
    expect(sim.world.query('proj')).toHaveLength(0);
    const radiance = caster.radiance;
    stepCompanions(sim, 0, emptyCommand(), emptyCommand());
    expect(sim.world.get(sim.world.query('proj')[0], 'proj')).toMatchObject({ kind: 'seeker', ownerCompanion: companion.slot });
    expect(caster.radiance).toBeCloseTo(radiance - 30);
    expect(a.hp).toBeCloseTo(before - a.maxHp * 0.02);
    expect(sim.playerActor.hp).toBe(sim.playerActor.maxHp);
  });

  it('returns Ember Focus without erasing purchased Arcana capacity', () => {
    const sim = new Sim({ hero: 'christian', seed: 73, heroAttributes: { hp: 0, magic: 3, damage: 0, speed: 0 } });
    sim.round = 2;
    sim.player.focus = 120;
    const { x, z } = sim.playerTf;
    sim.spawnEnemy('orc_grunt', x, z);
    spawnProj(sim, [x, 1.2, z], [0, 0, 1], 0, { kind: 'ember', dmg: 10 });
    sim.world.flush(); sim.rebuildHash(); stepProjectiles(sim, 0);
    expect(sim.player.focus).toBe(121);
  });

  it('lets a human companion parry and rewards the opening only once', () => {
    const sim = combat(); spawnCompanions(sim, [{ hero: 'wayward', level: 1, human: true }]);
    sim.world.flush();
    const companion = sim.companions[0];
    applyCompanionLoadout(sim, companion, newProfile());
    const body = compTf(sim, companion), hp = compActor(sim, companion).hp;
    body.yaw = 0;
    const attacker = sim.spawnEnemy('orc_grunt', body.x, body.z + 1);
    sim.world.flush();
    stepCompanions(sim, 0, emptyCommand(), { ...emptyCommand(), blockPress: true, blockHeld: true });
    expect(hitCompanion(sim, companion, 20, body.x, body.z + 1, 0, { attacker })).toBe('perfect');
    expect(compActor(sim, companion).hp).toBe(hp);
    expect(sim.world.get(attacker, 'enemy')!.ripostable).toBeGreaterThan(0);
    const reward = sim.valor;
    stepCompanions(sim, 0, emptyCommand(), { ...emptyCommand(), blockPress: true, blockHeld: true });
    expect(hitCompanion(sim, companion, 20, body.x, body.z + 1, 0, { attacker })).toBe('perfect');
    expect(sim.valor).toBe(reward);
    expect(sim.player.meter).toBe(0);
  });
});

describe('encounter accounting', () => {
  it('resolves lethal shield chip as one visible hit and only counts remaining HP', () => {
    const sim = combat();
    const enemy = sim.spawnEnemy('orc_shieldbearer', 0, 2);
    sim.world.flush(); sim.world.get(enemy, 'actor')!.hp = 5;
    expect(sim.damageEnemy(enemy, 60, { source: 'melee', fromX: 0, fromZ: 3 })).toBe(true);
    expect(sim.drain().filter(event => event.t === 'hit')).toEqual([expect.objectContaining({ blocked: true, killed: true, dmg: 5 })]);
    expect(sim.stats.damageDealt).toBe(5);
  });

  it('does not pay more routine Valor for splitting the same damage into ten hits', () => {
    function earn(hits: number) {
      const sim = combat();
      const target = sim.spawnEnemy('orc_grunt', 0, 0);
      const actor = sim.world.get(target, 'actor')!;
      actor.hp = actor.maxHp = 100;
      const enemy = sim.world.get(target, 'enemy')!;
      enemy.def = { ...enemy.def, armor: 0 };
      for (let i = 0; i < hits; i++) sim.damageEnemy(target, 100 / hits, { source: 'gun', kind: 'gun' });
      expect(actor.dead).toBe(true);
      return sim.stats.valorEarned;
    }
    expect(earn(1)).toBeGreaterThan(0);
    expect(earn(10)).toBe(earn(1));
  });

  it.each(['pilgrim', 'legend'] as const)('follows actual Masked Eight health on %s through overkill and burn', difficulty => {
    const sim = new Sim({ hero: 'christian', seed: 4, startRound: 10, difficulty });
    sim.startRound();
    const masks = Array.from({ length: 8 }, (_, i) => sim.spawnEnemy('masked_eight', i, 0));
    const perMask = sim.world.get(masks[0], 'actor')!.maxHp;
    expect(sim.bossMax).toBe(8 * perMask);
    sim.damageEnemy(masks[0], 99999, { source: 'gun' });
    expect(sim.bossTotal).toBe(7 * perMask);
    sim.applyBurn(masks[1], 1, perMask * 2);
    sim.stepStatus(1);
    expect(sim.bossTotal).toBe(6 * perMask);
    for (const mask of masks.slice(2, 4)) sim.damageEnemy(mask, 99999, { source: 'gun' });
    expect(sim.bossTotal).toBe(4 * perMask);
    expect(sim.crashDone).toBe(true);
    for (const mask of masks.slice(4)) sim.damageEnemy(mask, 99999, { source: 'gun' });
    expect(sim.bossTotal).toBe(0);
  });

  it.each([[9, 0.3], [10, 0.15]])('heals the party exactly once after round %s', (round, recovery) => {
    const sim = combat(); sim.round = round; sim.playerActor.hp = 1;
    spawnCompanions(sim, [{ hero: 'natalie', level: 1, human: true }]);
    sim.world.flush();
    const guest = compActor(sim, sim.companions[0]); guest.hp = 1;
    sim.endRound();
    expect(sim.playerActor.hp).toBeCloseTo(1 + sim.playerActor.maxHp * recovery);
    expect(guest.hp).toBeCloseTo(1 + guest.maxHp * recovery);
  });

  it('can down both players with hostile fire while allied fire remains nonlethal', () => {
    for (const team of [0, 1] as const) {
      const sim = combat();
      spawnCompanions(sim, [{ hero: 'natalie', level: 1, human: true }]);
      sim.world.flush();
      const companion = sim.companions[0], P2 = compActor(sim, companion), target = sim.playerTf;
      Object.assign(compTf(sim, companion), { x: target.x, z: target.z });
      sim.playerActor.hp = P2.hp = 8;
      sim.hazards.push({ kind: 'fire', x: target.x, z: target.z, r: 4, life: 2, maxLife: 2, dps: 30, team });
      sim.stepHazards(1);
      expect(sim.playerActor.hp).toBeCloseTo(team === 1 ? 0 : 0.01);
      expect(P2.hp).toBeCloseTo(team === 1 ? 0 : 0.01);
      expect(sim.stats.damageTaken).toBeGreaterThan(0);
      expect(sim.stats.companionDamageTaken).toBeGreaterThan(0);
    }
  });

  it('checks contact-time cover when a previously committed melee strike resolves', () => {
    const sim = combat();
    const { x, z } = sim.playerTf;
    const attacker = sim.spawnEnemy('orc_grunt', x, z - 1);
    const enemy = sim.world.get(attacker, 'enemy')!;
    Object.assign(enemy, { state: 'windup', t: 0 });
    const cover = vi.spyOn(sim.arena.grid, 'los').mockReturnValue(false);
    try {
      stepEnemies(sim, 1 / 60);
      expect(cover).toHaveBeenCalled();
      expect(sim.playerActor.hp).toBe(sim.playerActor.maxHp);
    } finally { cover.mockRestore(); }
  });

  it('backs an archer off an overlapping target without NaN coordinates', () => {
    const sim = combat();
    const target = sim.playerTf;
    const archer = sim.spawnEnemy('orc_archer', target.x, target.z);
    stepEnemies(sim, 1 / 60);
    const position = sim.world.get(archer, 'tf')!;
    expect([position.x, position.z, position.vx, position.vz].every(Number.isFinite)).toBe(true);
  });
});
