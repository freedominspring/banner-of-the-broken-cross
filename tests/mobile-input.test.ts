import { afterEach, describe, expect, it, vi } from 'vitest';
import { TouchInputState, defaultTouchOptions, sanitizeTouchOptions, touchStickResponse } from '../src/engine/input/mobile-input';
import { InputMapper, PAD, type RawInput } from '../src/engine/input/actions';
import { BrowserDevices } from '../src/engine/input/devices';
import { CommandResolver, type CommandContext } from '../src/game/command';
import { androidGamepad } from '../src/engine/native-android';

const context = (extra: Partial<CommandContext> = {}): CommandContext => ({ camYaw: 0, camPitch: 0, eye: [0, 1.6, 0], mode: 'melee', promptVisible: false, finisherAvailable: false, aiming: false, wheel: 0, ...extra });
const raw = (touch: TouchInputState, pad?: Gamepad): RawInput => ({ keys: new Set(), mouseButtons: new Set(), mouseDx: 0, mouseDy: 0, wheel: 0, kbmActivity: false,
  touch: touch.poll(), pad: pad?.connected ? { id: pad.id, connected: true, axes: [...pad.axes], buttons: pad.buttons.map(b => b.value) } : null });

afterEach(() => vi.unstubAllGlobals());

it('uses captured desktop mouse movement for ordinary orbit at full mouse sensitivity', () => {
  const mapper = new InputMapper();
  mapper.settings.mouseSens = 2;
  mapper.settings.invertX = true;
  mapper.settings.aimSensMult = .5;
  mapper.aimingHint = true;
  mapper.update({ keys: new Set(['KeyW']), mouseButtons: new Set(), mouseDx: 40, mouseDy: 20,
    wheel: 0, kbmActivity: true, pad: null }, 1 / 60);

  expect(mapper.activeDevice).toBe('kbm');
  expect(mapper.orbitLook(true, false)[0]).toBeCloseTo(-.096);
  expect(mapper.orbitLook(true, false)[1]).toBeCloseTo(.048);
  expect(mapper.look[0]).toBeCloseTo(-.048);
  expect(mapper.orbitLook(false, false)).toEqual([0, 0]);
});

it('keeps controller orbit available when only the keyboard is active and the mouse is captured', () => {
  const mapper = new InputMapper();
  const input = { keys: new Set(['KeyW']), mouseButtons: new Set<number>(), mouseDx: 0, mouseDy: 0,
    wheel: 0, kbmActivity: true, pad: null };
  mapper.update(input, 1 / 60);
  mapper.update({ ...input, pad: { id: 'Xbox', connected: true, axes: [0, 0, .65, .3], buttons: [] } }, 1 / 60);

  expect(mapper.activeDevice).toBe('kbm');
  expect(mapper.padLook[0]).toBeGreaterThan(0);
  expect(mapper.orbitLook(true, false)).toEqual(mapper.padLook);
});

describe('Android dual-stick input', () => {
  it('defaults older touch settings to normal directions without changing other preferences', () => {
    const touch = sanitizeTouchOptions({ leftHanded: true, sensitivity: 1.4 });
    expect(touch).toMatchObject({ invertX: false, invertY: false, leftHanded: true, sensitivity: 1.4 });
    expect(sanitizeTouchOptions({ invertX: true, invertY: 'true' as unknown as boolean })).toMatchObject({ invertX: true, invertY: false });
  });

  it.each([[false, false], [true, false], [false, true], [true, true]])('keeps Android camera axis choices independent (X=%s, Y=%s)', (invertX, invertY) => {
    const touch = new TouchInputState(), mapper = new InputMapper();
    mapper.settings.invertX = mapper.settings.invertY = true;
    const options = sanitizeTouchOptions({ invertX, invertY });
    touch.setLookInversion(options);
    touch.setLookStick([.5, -.2], options);
    touch.addLook(.2, -.1, true);
    const dt = 1 / 30, input = raw(touch);
    mapper.update({ ...input, mouseDx: 20, mouseDy: 10 }, dt);

    const x = (.2 + .5 * 230 * Math.PI / 180 * dt) * (invertX ? -1 : 1);
    const y = (-.1 - .2 * 125 * Math.PI / 180 * dt) * (invertY ? -1 : 1);
    expect(mapper.touchOrbit[0]).toBeCloseTo(x);
    expect(mapper.touchOrbit[1]).toBeCloseTo(y);
    expect(mapper.look[0]).toBeCloseTo(x - 20 * mapper.settings.mouseSens * .0012);
    expect(mapper.look[1]).toBeCloseTo(y - 10 * mapper.settings.mouseSens * .0012);
    expect(input.touch?.look).toEqual([.2, -.1]);
    expect(input.touch?.lookStick?.axes).toEqual([.5, -.2]);
  });

  it('filters center jitter, keeps fine movement, and caps diagonal speed', () => {
    expect(touchStickResponse(.05, -.06, .11, 1.65)).toEqual([0, 0]);
    const fine = touchStickResponse(.35, -.2, .11, 1.65);
    expect(Math.hypot(...fine)).toBeGreaterThan(.08);
    expect(Math.hypot(...fine)).toBeLessThan(.25);
    expect(fine[0] / fine[1]).toBeCloseTo(-1.75);
    expect(Math.hypot(...touchStickResponse(2, -2, .11, 1.65))).toBeCloseTo(1);
  });

  it('integrates a held look axis at the same speed at different frame rates and stops on release', () => {
    const orbitOver = (fps: number, aiming: boolean) => {
      const stick = new TouchInputState(), mapper = new InputMapper(); mapper.aimingHint = aiming;
      stick.setLookStick([.5, -.2], defaultTouchOptions());
      stick.setMove(.2, .6);
      let yaw = 0;
      for (let frame = 0; frame < fps; frame++) {
        mapper.update(raw(stick), 1 / fps);
        expect(mapper.move).toEqual([.2, .6]);
        expect(mapper.activeDevice).toBe('touch');
        yaw += mapper.touchOrbit[0];
      }
      stick.releaseLookStick(); mapper.update(raw(stick), 1 / fps);
      expect(mapper.touchOrbit).toEqual([0, 0]);
      expect(mapper.look).toEqual([0, 0]);
      return yaw;
    };
    const normal = orbitOver(30, false);
    expect(normal).toBeCloseTo(.5 * 230 * Math.PI / 180);
    expect(orbitOver(60, false)).toBeCloseTo(normal);
    expect(orbitOver(60, true)).toBeCloseTo(normal * .55);
  });

  it('keeps button drags out of unaimed orbit and discards the held camera stick on suspension', () => {
    const touch = new TouchInputState(), mapper = new InputMapper();
    touch.addLook(.1, -.2); touch.addLook(.3, -.1, true);
    mapper.update(raw(touch), .03);
    expect(mapper.touchLook[0]).toBeCloseTo(.4);
    expect(mapper.touchOrbit).toEqual([.3, -.1]);
    touch.setLookStick([1, 0], defaultTouchOptions()); touch.setSuspended(true); touch.setSuspended(false);
    mapper.update(raw(touch), .03);
    expect(mapper.touchOrbit).toEqual([0, 0]);
  });
});

describe('shared controller camera input', () => {
  it('isolates calibrated orbit deltas while retaining combined ADS look', () => {
    const touch = new TouchInputState(), mapper = new InputMapper(), dt = .1;
    const { settings } = mapper;
    settings.invertX = settings.invertY = true;
    mapper.aimingHint = true;
    const pad = androidGamepad({ index: 0, id: 'Xbox', connected: true, axes: [0, 0, .3, .4] });
    touch.addLook(.2, -.1);
    mapper.update({ ...raw(touch, pad), mouseDx: 12, mouseDy: -9, kbmActivity: true }, dt);

    const response = ((.5 - settings.deadzone) / (settings.outerDeadzone - settings.deadzone)) ** settings.lookCurve;
    const horizontal = -.6 * response * settings.lookSpeedH * Math.PI / 180 * dt;
    const vertical = -.8 * response * settings.lookSpeedV * Math.PI / 180 * dt;
    const mouseScale = .0012 * settings.mouseSens * settings.aimSensMult;
    expect(mapper.padLook[0]).toBeCloseTo(horizontal);
    expect(mapper.padLook[1]).toBeCloseTo(vertical);
    expect(mapper.look[0]).toBeCloseTo(horizontal * settings.aimSensMult - 12 * mouseScale - .2);
    expect(mapper.look[1]).toBeCloseTo(vertical * settings.aimSensMult + 9 * mouseScale + .1);

    const drifting = androidGamepad({ index: 0, id: 'Xbox', connected: true, axes: [0, 0, .04, .02] });
    mapper.update(raw(touch, drifting), dt);
    expect(mapper.padLook).toEqual([0, 0]);
    touch.addLook(.2, -.1);
    mapper.update(raw(touch), dt);
    expect(mapper.padLook).toEqual([0, 0]);
    expect(mapper.look).toEqual([-.2, .1]);
  });

  it('keeps the claimed guest slot isolated after a host controller disconnects', () => {
    const hostVibration = vi.fn(), guestVibration = vi.fn();
    const host = { ...androidGamepad({ index: 0, id: 'Xbox', connected: true, axes: [0, 0, .4, 0] }), vibrationActuator: { playEffect: hostVibration } };
    const guest = { ...androidGamepad({ index: 1, id: 'Xbox', connected: true, axes: [0, 0, -.7, 0] }), vibrationActuator: { playEffect: guestVibration } };
    let pads = [host, guest] as (typeof host | typeof guest | null)[];
    vi.stubGlobal('navigator', { getGamepads: () => pads, userAgent: '' });
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('document', new EventTarget());
    const devices = new BrowserDevices({} as HTMLCanvasElement);
    try {
      expect(devices.poll(1).pad?.axes[2]).toBe(.4);
      expect(devices.pollPad(1).pad?.axes[2]).toBe(-.7);
      devices.rumble(.5, .2, 100, 1, undefined, 1);
      expect(hostVibration).toHaveBeenCalledTimes(1);
      expect(guestVibration).not.toHaveBeenCalled();

      pads = [null, guest];
      expect(devices.poll(1).pad).toBeNull();
      expect(devices.pollPad(1).pad?.axes[2]).toBe(-.7);
      devices.rumble(.5, .2, 100, 1, undefined, 1);
      expect(guestVibration).not.toHaveBeenCalled();
      devices.rumble(.5, .2, 100, 1, 1, 1);
      expect(guestVibration).toHaveBeenCalledTimes(1);
    } finally { devices.dispose(); }
  });
});

describe('mobile input through the production mapper and command resolver', () => {
  it('retains a short tap until one poll, then releases without another attack', () => {
    const touch = new TouchInputState(), mapper = new InputMapper(), resolver = new CommandResolver();
    touch.hold('attackLight', 1); touch.release(1); mapper.update(raw(touch), .12);
    expect(mapper.activeDevice).toBe('touch'); expect(resolver.resolve(mapper, context({ promptVisible: true }), .12).light).toBe(true);
    mapper.update(raw(touch), .12); const command = resolver.resolve(mapper, context({ promptVisible: true }), .12);
    expect(command.light).toBe(false); expect(command.interactPress).toBe(false); expect(mapper.get('attackLight').released).toBe(true);
  });
  it('keeps independent owners of one button and cancels only the lost pointer', () => {
    const touch = new TouchInputState(); touch.hold('block', 1); touch.hold('block', 2); touch.release(1, true);
    expect(touch.poll().actions.block).toBe(1); expect(touch.heldAction('block')).toBe(true);
    touch.release(2, true); expect(touch.poll().actions.block).toBeUndefined();
  });
  it('cancels a pending tap without deleting a different finger or pulse', () => {
    const touch = new TouchInputState(); touch.hold('attackLight', 1); touch.hold('dodge', 2); touch.pulse('attackLight'); touch.release(1, true);
    expect(touch.poll().presses).toEqual(expect.arrayContaining(['attackLight', 'dodge']));
    touch.release(2, true); expect(touch.poll().actions).toEqual({});
  });
  it('autoattack pulses generate fresh edges while the button remains held', () => {
    const touch = new TouchInputState(), mapper = new InputMapper(), resolver = new CommandResolver();
    touch.hold('attackLight', 1); mapper.update(raw(touch), .01); expect(resolver.resolve(mapper, context(), .01).light).toBe(true);
    mapper.update(raw(touch), .1); expect(resolver.resolve(mapper, context(), .1).light).toBe(false);
    touch.pulse('attackLight'); mapper.update(raw(touch), .25); expect(resolver.resolve(mapper, context(), .25).light).toBe(true);
    expect(mapper.get('attackLight').held).toBe(true);
  });
  it('keeps dedicated Interact separate from attack while holding multiple fingers', () => {
    const touch = new TouchInputState(), mapper = new InputMapper(), resolver = new CommandResolver();
    touch.hold('interact', 1); touch.hold('block', 2); touch.setMove(.6, .8);
    for (let i = 0; i < 10; i++) { mapper.update(raw(touch), .1); const c = resolver.resolve(mapper, context({ promptVisible: true }), .1); expect(c.interactHeld).toBe(true); expect(c.light).toBe(false); expect(c.blockHeld).toBe(true); }
    expect(mapper.get('interact').holdTime).toBeCloseTo(.9); expect(mapper.move).toEqual([.6, .8]);
  });
  it.each(['gun', 'magic'] as const)('keeps touch aim and fire independent in %s', mode => {
    const touch = new TouchInputState(), mapper = new InputMapper(), resolver = new CommandResolver();
    const command = () => { mapper.update(raw(touch), .02); return resolver.resolve(mapper, context({ mode }), .02); };
    touch.hold('attackHeavy', 1);
    expect(command()).toMatchObject({ aim: true, firePress: false, fireHeld: false, heavyPress: false });
    touch.hold('attackLight', 2);
    expect(command()).toMatchObject({ aim: true, firePress: true, fireHeld: true, light: false });
    touch.release(1);
    expect(command()).toMatchObject({ aim: false, firePress: false, fireHeld: true });
    touch.hold('attackHeavy', 1); touch.release(2);
    expect(command()).toMatchObject({ aim: true, firePress: false, fireHeld: false });
    touch.release(1, true);
    expect(command()).toMatchObject({ aim: false, firePress: false, fireHeld: false });
  });
  it('discards move, look, holds and pulses on suspend and requires a fresh press after resume', () => {
    const touch = new TouchInputState(), mapper = new InputMapper(), resolver = new CommandResolver();
    touch.hold('attackLight', 1); touch.setMove(1, 0); touch.addLook(.2, .1); touch.pulse('ability1');
    touch.setSuspended(true); touch.hold('attackLight', 2); touch.addLook(1, 1); touch.setMove(1, 1); touch.pulse('ultimate'); touch.setSuspended(false);
    mapper.update(raw(touch), .1); const c = resolver.resolve(mapper, context(), .1);
    expect(c.light).toBe(false); expect(c.ability1).toBe(false); expect(c.ultimate).toBe(false); expect(mapper.move).toEqual([0, 0]); expect(mapper.look).toEqual([0, 0]);
    touch.hold('attackLight', 3); mapper.update(raw(touch), .1); expect(resolver.resolve(mapper, context(), .1).light).toBe(true);
  });
  it('bounds finite movement and consumes look once, without overflow/NaN', () => {
    const touch = new TouchInputState(); touch.setMove(Number.MAX_VALUE, Number.MAX_VALUE); touch.addLook(.2, -.1); touch.addLook(.3, .2);
    const first = touch.poll(); expect(Math.hypot(...first.move)).toBeCloseTo(1); expect(first.look[0]).toBeCloseTo(.5); expect(first.look[1]).toBeCloseTo(.1);
    expect(touch.poll().look).toEqual([0, 0]); touch.setMove(NaN, Infinity); touch.addLook(Infinity, NaN); touch.hold('block', NaN);
    expect(touch.poll().move.every(Number.isFinite)).toBe(true); expect(touch.heldAction('block')).toBe(false);
  });
  it('supports controller → touch → controller handoff while preserving an independent held block', () => {
    const touch = new TouchInputState(), mapper = new InputMapper(), resolver = new CommandResolver(), buttons = Array(17).fill(0); buttons[PAD.RB] = 1;
    const pad = androidGamepad({ index: 0, id: 'Xbox (045e:028e)', connected: true, buttons, axes: [0, 0, 0, 0] });
    mapper.update(raw(touch, pad), .01); expect(mapper.activeDevice).toBe('pad');
    touch.hold('interact', 4); mapper.update(raw(touch, pad), .01); expect(mapper.activeDevice).toBe('touch');
    const c = resolver.resolve(mapper, context(), .01); expect(c.interactHeld).toBe(true); expect(c.blockHeld).toBe(true);
    touch.clear(); mapper.update(raw(touch, pad), .01); expect(mapper.activeDevice).toBe('pad'); expect(resolver.resolve(mapper, context(), .01).blockHeld).toBe(true);
  });
  it.each([{ id: 'Controller (045e:028e)', family: 'xbox' }, { id: 'Controller (054c:0ce6)', family: 'playstation' }, { id: 'Controller (057e:2009)', family: 'nintendo' }])('recognizes padded native IDs: $family', ({ id, family }) => {
    const mapper = new InputMapper(); mapper.update(raw(new TouchInputState(), androidGamepad({ index: 0, id, connected: true })), .1); expect(mapper.padType).toBe(family);
  });
  it('normalizes analog native triggers before resolving firearm commands', () => {
    const buttons = Array(17).fill(0); buttons[PAD.LT] = .4; buttons[PAD.RT] = 99;
    const mapper = new InputMapper(); mapper.update(raw(new TouchInputState(), androidGamepad({ index: 0, id: 'Xbox', connected: true, buttons, axes: [Infinity, 0, 0, 0] })), .01);
    const c = new CommandResolver().resolve(mapper, context(), .01); expect(c.aim).toBe(true); expect(c.fireHeld).toBe(true); expect(c.firePress).toBe(true); expect(mapper.move).toEqual([0, 0]);
  });
  it('sanitizes configuration without accepting malformed lifecycle/scale values', () => {
    const clean = sanitizeTouchOptions({ scale: 100, opacity: -.1, sensitivity: Infinity, leftHanded: 'yes' as unknown as boolean });
    expect(clean.scale).toBe(1.45); expect(clean.opacity).toBe(.25); expect(clean.sensitivity).toBe(defaultTouchOptions().sensitivity); expect(clean.leftHanded).toBe(false);
  });
});
