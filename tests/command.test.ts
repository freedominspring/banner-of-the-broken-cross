import { describe, it, expect } from 'vitest';
import { applyCombatView, CommandResolver, type InputView, type CommandContext } from '../src/game/command';
import type { ActionId, ActionState } from '../src/engine/input/actions';
import { OrbitCamera } from '../src/game/render/camera';
import { giveWeapon, moveWorld } from '../src/game/player';
import { activeWindow, stepRanged } from '../src/game/guns';
import { Sim } from '../src/game/sim';
import { Grid } from '../src/engine/grid';
import { emptyCommand } from '../src/game/types';

function view(dev: 'kbm' | 'pad', st: Partial<Record<ActionId, Partial<ActionState>>>): InputView {
  return { activeDevice: dev, move: [0, 0], get: (a: ActionId) => ({ pressed: false, held: false, released: false, value: 0, holdTime: 0, device: dev, ...(st[a] ?? {}) }) };
}
const ctx = (o: Partial<CommandContext> = {}): CommandContext => ({ camYaw: 0, camPitch: 0, eye: [0, 1.6, 0], mode: 'melee', promptVisible: false, finisherAvailable: false, aiming: false, wheel: 0, ...o });

describe('CommandResolver (§26.3 pad X tap/hold)', () => {
  it('discards unfinished combat gestures after an inventory/menu confirmation', () => {
    const r = new CommandResolver();
    r.resolve(view('pad', { attackLight: { pressed: true, held: true } }), ctx({ promptVisible: true }), 0.1);
    r.reset();
    expect(r.resolve(view('pad', {}), ctx({ promptVisible: true }), 1 / 60).light).toBe(false);
    expect(r.padHoldProgress).toBe(0);
    r.resolve(view('kbm', { ability1: { pressed: true, held: true } }), ctx(), 0.01); r.reset();
    expect(r.resolve(view('kbm', {}), ctx(), 0.2).ability1).toBe(false);
  });
  it('pad X with no prompt is a Light attack', () => {
    const r = new CommandResolver(); const c = r.resolve(view('pad', { attackLight: { pressed: true, held: true } }), ctx(), 1 / 60);
    expect(c.light).toBe(true); expect(c.interactPress).toBe(false);
  });
  it('tap at a prompt is still Light (sent on release)', () => {
    const r = new CommandResolver(); const dt = 1 / 60;
    let c = r.resolve(view('pad', { attackLight: { pressed: true, held: true } }), ctx({ promptVisible: true }), dt); expect(c.light).toBe(false);
    c = r.resolve(view('pad', { attackLight: { held: true } }), ctx({ promptVisible: true }), dt); expect(c.light).toBe(false);
    c = r.resolve(view('pad', {}), ctx({ promptVisible: true }), dt); expect(c.light).toBe(true); expect(c.interactHeld).toBe(false);
  });
  it('hold X 0.4s at a prompt interacts and never attacks', () => {
    const r = new CommandResolver(); const dt = 1 / 60; let interacted = false, attacked = false;
    r.resolve(view('pad', { attackLight: { pressed: true, held: true } }), ctx({ promptVisible: true }), dt);
    for (let i = 0; i < 40; i++) { const c = r.resolve(view('pad', { attackLight: { held: true } }), ctx({ promptVisible: true }), dt); interacted ||= c.interactHeld; attacked ||= c.light; }
    const c = r.resolve(view('pad', {}), ctx({ promptVisible: true }), dt); attacked ||= c.light;
    expect(interacted).toBe(true); expect(attacked).toBe(false);
  });
  it('tap at a finisher prompt performs the finisher', () => {
    const r = new CommandResolver(); const c = r.resolve(view('pad', { attackLight: { pressed: true, held: true } }), ctx({ finisherAvailable: true, promptVisible: true }), 1 / 60);
    expect(c.interactPress).toBe(true); expect(c.light).toBe(false);
  });
  it('while aiming X reloads, Y alt-fires, interact is unavailable', () => {
    const r = new CommandResolver(); const c = r.resolve(view('pad', { aimRanged: { held: true }, attackLight: { pressed: true, held: true }, attackHeavy: { pressed: true, held: true } }), ctx({ promptVisible: true }), 1 / 60);
    expect(c.reload).toBe(true); expect(c.alt).toBe(true); expect(c.light).toBe(false); expect(c.interactPress).toBe(false);
  });
  it('reloads from the hip with X and supports the active reload second press', () => {
    const sim = new Sim({ hero: 'christian', seed: 73 });
    expect(giveWeapon(sim, sim.player, 'service_pistol')).toBe(true);
    const gun = sim.player.spoils[sim.player.gunSlot]!.gun!;
    const size = gun.def.gun!.mag;
    gun.mag = size - 4;
    const resolver = new CommandResolver(), context = ctx({ mode: 'gun', firstPerson: true });
    const press = view('pad', { attackLight: { pressed: true, held: true } });
    const start = resolver.resolve(press, context, .01);
    expect(start).toMatchObject({ reload: true, light: false, aim: false, interactPress: false });
    stepRanged(sim, sim.player, 0, start);
    expect(gun.reloadT).toBeGreaterThan(0);

    resolver.resolve(view('pad', {}), context, .02);
    const [early, late] = activeWindow(sim, sim.player, gun);
    gun.reloadT = gun.reloadDur * (1 - (early + late) / 2);
    const active = resolver.resolve(press, context, .01);
    expect(active.reload).toBe(true);
    stepRanged(sim, sim.player, 0, active);
    expect(gun.mag).toBe(size);
    expect(sim.drain()).toContainEqual(expect.objectContaining({ t: 'reload', stage: 'active' }));
  });
  it('disambiguates a hip reload tap from a hold to interact and a finisher', () => {
    const resolver = new CommandResolver();
    const prompt = ctx({ mode: 'gun', firstPerson: true, promptVisible: true });
    const press = view('pad', { attackLight: { pressed: true, held: true } });
    const held = view('pad', { attackLight: { held: true } });
    const release = view('pad', {});
    expect(resolver.resolve(press, prompt, .1).reload).toBe(false);
    expect(resolver.resolve(release, prompt, .1)).toMatchObject({ reload: true, light: false, interactPress: false });
    expect(resolver.resolve(press, prompt, .1).reload).toBe(false);
    expect(resolver.resolve(held, prompt, .4)).toMatchObject({ reload: false, light: false, interactPress: true, interactHeld: true, interactPrimed: true });
    expect(resolver.resolve(release, prompt, .1)).toMatchObject({ reload: false, light: false, interactPress: false });
    expect(resolver.resolve(press, { ...prompt, finisherAvailable: true }, .1)).toMatchObject({ reload: false, light: false, interactPress: true });
  });
  it('pad A is Jump only', () => {
    const r = new CommandResolver(); const c = r.resolve(view('pad', { jump: { pressed: true, held: true } }), ctx({ promptVisible: true }), 1 / 60);
    expect(c.jump).toBe(true); expect(c.interactPress).toBe(false);
  });
  it('KB+M modes: LMB/RMB are melee in Melee mode, fire/aim in Gun mode', () => {
    const r = new CommandResolver(); const v = view('kbm', { attackLight: { pressed: true, held: true }, attackHeavy: { held: true } });
    let c = r.resolve(v, ctx({ mode: 'melee' }), 1 / 60); expect(c.light).toBe(true); expect(c.heavyHeld).toBe(true); expect(c.aim).toBe(false);
    c = r.resolve(v, ctx({ mode: 'gun' }), 1 / 60); expect(c.firePress).toBe(true); expect(c.aim).toBe(true); expect(c.light).toBe(false);
  });
});

describe('commands with a follow view', () => {
  it('keeps movement on the scene bearing and unaimed attacks on the character facing', () => {
    const camera = new OrbitCamera();
    camera.look(Math.PI / 2, .3);
    const cmd = { ...emptyCommand(), moveY: 1, firePress: true };
    applyCombatView(cmd, camera, -Math.PI / 2, 0, true, [1, 1]);
    expect(moveWorld(cmd)).toEqual([0, 1]);
    expect(camera.yaw).toBeCloseTo(Math.PI / 2);
    expect(cmd.camYaw).toBe(-Math.PI / 2);
    expect(cmd.camPitch).toBe(0);
    expect(cmd.eyeX).toBeNaN();
  });

  it('keeps a turn-and-fire command on the same camera pose as the visible reticle', () => {
    const camera = new OrbitCamera();
    camera.eye = [12, 3, 4];
    camera.look(.2, .05);
    const cmd = { ...emptyCommand(), aim: true, moveY: 1, firePress: true };
    applyCombatView(cmd, camera, -1, 0, true, [Math.PI / 2, -.15]);
    expect(cmd.camYaw).toBeCloseTo(.2);
    expect(cmd.camPitch).toBeCloseTo(.27);
    expect([cmd.eyeX, cmd.eyeY, cmd.eyeZ]).toEqual(camera.eye);
    expect(moveWorld(cmd)[0]).toBeCloseTo(Math.sin(.2));
    expect(camera.yaw).toBeCloseTo(.2 + Math.PI / 2);
    expect(camera.pitch).toBeCloseTo(.12);
  });

  it.each([false, true])('uses the first-person hip or ADS ray and movement basis (ADS %s)', aiming => {
    const camera = new OrbitCamera(), grid = new Grid(-10, -10, 20, 20);
    grid.solid.fill(0);
    camera.setFirstPerson(true, Math.PI / 2);
    camera.orientAim(true, [0, -.2]);
    camera.update(1 / 60, 2, 0, 3, grid, { ads: 0, shoulderSide: 1, kick: { pitch: .02, yaw: .03 }, shake: [0, 0, 0], fovPunch: 0, aspect: 16 / 9 });
    const cmd = { ...emptyCommand(), aim: aiming, moveY: 1 };
    applyCombatView(cmd, camera, 0, 0, true, [.3, .1], true);
    expect(cmd.aim).toBe(aiming);
    expect(cmd).toMatchObject({ firstPerson: true, moveYaw: Math.PI / 2 });
    expect(cmd.camYaw).toBeCloseTo(Math.PI / 2 + .03);
    expect(cmd.camPitch).toBeCloseTo(-.22);
    expect([cmd.eyeX, cmd.eyeY, cmd.eyeZ]).toEqual(camera.eye);
    expect(moveWorld(cmd)[0]).toBeCloseTo(1);
    expect(camera.yaw).toBeCloseTo(Math.PI / 2 + .3);
  });

  it('blocks aim input during a story-controlled view even if the trigger is held', () => {
    const camera = new OrbitCamera();
    const cmd = { ...emptyCommand(), aim: true, moveY: 1 };
    applyCombatView(cmd, camera, 0, Math.PI, false, [.8, .3]);
    expect(cmd.aim).toBe(false);
    expect(camera.yaw).toBe(0);
    expect(moveWorld(cmd)[1]).toBeCloseTo(-1);
  });
});
