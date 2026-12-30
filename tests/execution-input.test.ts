import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultBindings, InputMapper, PAD, type RawInput } from '../src/engine/input/actions';
import { glyph } from '../src/engine/input/glyphs';
import { TouchInputState } from '../src/engine/input/mobile-input';
import { CommandResolver, EXECUTION_CHORD_WINDOW, type CommandContext } from '../src/game/command';
import { CommandLatch } from '../src/game/command-latch';
import { emptyCommand } from '../src/game/types';
import { loadOptions, saveOptions } from '../src/game/ui/settings';

const context: CommandContext = { camYaw: 0, camPitch: 0, eye: [0, 1, 0], mode: 'melee', promptVisible: false, finisherAvailable: false, aiming: false, wheel: 0 };
const frame = 1 / 60;
const rawInput = (partial: Partial<RawInput> = {}): RawInput => ({
  keys: new Set(), mouseButtons: new Set(), mouseDx: 0, mouseDy: 0, wheel: 0, pad: null, kbmActivity: false, ...partial,
});
const rawPad = (...indices: number[]) => {
  const buttons = new Array<number>(18).fill(0);
  for (const index of indices) buttons[index] = 1;
  return rawInput({ pad: { connected: true, id: 'Xbox', buttons, axes: [0, 0, 0, 0] } });
};
const seat = () => {
  const mapper = new InputMapper(), resolver = new CommandResolver(), latch = new CommandLatch();
  return { mapper, resolver, latch, input(raw: RawInput, dt = frame, ctx = context) { mapper.update(raw, dt); return resolver.resolve(mapper, ctx, dt); } };
};

afterEach(() => vi.unstubAllGlobals());

describe('execution input', () => {
  it('defaults to N, shows real Xbox and PlayStation glyphs, and preserves V', () => {
    const controls = seat();
    expect(controls.input(rawInput({ keys: new Set(['KeyN']), kbmActivity: true })).execution).toBe(true);
    expect(controls.input(rawInput({ keys: new Set(['KeyN']), kbmActivity: true })).execution).toBeFalsy();
    expect(controls.input(rawInput({ keys: new Set(['KeyV']), kbmActivity: true }))).toMatchObject({ quickMelee: true });
    const binding = { type: 'key', code: 'KeyU' } as const;
    controls.mapper.rebind('execution', 0, binding);
    expect(controls.input(rawInput({ keys: new Set(['KeyU']), kbmActivity: true })).execution).toBe(true);
    expect(glyph(controls.mapper.bindings, 'execution', 'kbm')).toBe('U');
    expect(glyph(controls.mapper.bindings, 'execution', 'pad')).toBe('B+Y');
    expect(glyph(controls.mapper.bindings, 'execution', 'pad', 'playstation')).toBe('○+△');
    expect(glyph(controls.mapper.bindings, 'execution', 'touch')).toBe('More → Execute');
  });

  it('keeps an old custom binding on N and saves an execution keyboard rebind', () => {
    const stored = new Map<string, string>(), binding = { type: 'key', code: 'KeyN' } as const;
    vi.stubGlobal('localStorage', { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => stored.set(key, value) });
    stored.set('barbelo.options.v1', JSON.stringify({ bindings: { quickMelee: { kbm: [binding], pad: [] } } }));
    const options = loadOptions();
    expect(options.bindings.quickMelee.kbm).toEqual([binding]);
    expect(options.bindings.execution.kbm).toEqual([]);
    options.bindings.execution.kbm = [{ type: 'key', code: 'KeyU' }];
    saveOptions(options);
    expect(loadOptions().bindings.execution).toEqual({ kbm: options.bindings.execution.kbm, pad: defaultBindings().execution.pad });
  });

  it.each([[PAD.B, PAD.Y], [PAD.Y, PAD.B]])('consumes near-simultaneous controller buttons %i then %i together', (first, second) => {
    const controls = seat();
    expect(controls.input(rawPad(first))).toMatchObject({ dodge: false, heavyPress: false, heavyHeld: false });
    const chord = controls.input(rawPad(first, second));
    expect(chord).toMatchObject({ execution: true, dodge: false, heavyPress: false, heavyHeld: false });
    for (const raw of [rawPad(first, second), rawPad(second), rawPad(first, second)]) {
      const sameHold = controls.input(raw);
      expect(sameHold.execution).toBeFalsy();
      expect(sameHold).toMatchObject({ dodge: false, heavyPress: false, heavyHeld: false });
    }
    controls.input(rawPad());
    expect(controls.input(rawPad(first, second)).execution).toBe(true);
  });

  it('keeps independent dodge, heavy, reload, alternate fire and modifier controls', () => {
    const controls = seat();
    controls.input(rawPad(PAD.B));
    expect(controls.input(rawPad())).toMatchObject({ dodge: true, heavyPress: false });
    controls.input(rawPad(PAD.Y));
    expect(controls.input(rawPad(PAD.Y), EXECUTION_CHORD_WINDOW + .001)).toMatchObject({ dodge: false, heavyPress: true, heavyHeld: true });
    expect(controls.input(rawPad(PAD.Y, PAD.B))).toMatchObject({ dodge: true, heavyPress: false, heavyHeld: true });
    controls.input(rawPad());
    const aiming = controls.input(rawPad(PAD.LT, PAD.B, PAD.Y, PAD.X));
    expect(aiming).toMatchObject({ aim: true, dodge: true, alt: true, reload: true });
    expect(aiming.execution).toBeFalsy();
    controls.input(rawPad());
    const modifier = controls.input(rawPad(PAD.LB, PAD.B, PAD.Y));
    expect(modifier).toMatchObject({ dodge: true, ability2: true });
    expect(modifier.execution).toBeFalsy();
  });

  it('preserves a separately rebound controller dodge and the normal menu Back action', () => {
    const controls = seat();
    controls.mapper.rebind('dodge', 0, { type: 'padButton', index: PAD.R3 });
    const command = controls.input(rawPad(PAD.B, PAD.Y, PAD.R3));
    expect(command).toMatchObject({ execution: true, dodge: true, heavyPress: false });
    expect(controls.mapper.pressed('uiBack')).toBe(true);
  });

  it('drops an unfinished gesture at pause or controller disconnect', () => {
    const controls = seat();
    controls.input(rawPad(PAD.B));
    controls.resolver.reset();
    expect(controls.input(rawPad()).dodge).toBe(false);
    controls.input(rawPad(PAD.Y));
    expect(controls.input(rawInput()).heavyPress).toBe(false);
  });

  it('delivers execution once across fixed steps, independently for P1 and P2', () => {
    const p1 = seat(), p2 = seat();
    p1.latch.capture(p1.input(rawPad(PAD.B, PAD.Y)), 0, 'P1');
    p2.latch.capture(p2.input(rawPad(PAD.B)), 0, 'P2');
    p1.latch.capture(p1.input(rawPad(PAD.B, PAD.Y)), frame, 'P1');
    p2.latch.capture(p2.input(rawPad(PAD.B, PAD.Y)), frame, 'P2');
    const primary = emptyCommand(), secondary = emptyCommand();
    p1.latch.deliver(primary, .022); p2.latch.deliver(secondary, .028);
    expect([primary, secondary].map(c => [c.execution, c.dodge, c.heavyPress])).toEqual([[true, false, false], [true, false, false]]);
    const next1 = emptyCommand(), next2 = emptyCommand();
    p1.latch.deliver(next1, .031); p2.latch.deliver(next2, .033);
    expect(next1.execution).toBeFalsy(); expect(next2.execution).toBeFalsy();
  });

  it('keeps a quick touchscreen Execute tap until the next resolve', () => {
    const controls = seat(), touch = new TouchInputState();
    touch.hold('execution', 10); touch.release(10);
    expect(controls.input(rawInput({ touch: touch.poll() })).execution).toBe(true);
    expect(controls.input(rawInput({ touch: touch.poll() })).execution).toBeFalsy();
  });
});
