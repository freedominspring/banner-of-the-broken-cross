import { describe, expect, it, vi } from 'vitest';
import { TowerCamera, handleWorldFx, updateFloorFx } from '../src/game/client';
import { Grid } from '../src/engine/grid';
import { OrbitCamera, worldToScreen } from '../src/game/render/camera';
import { Fx } from '../src/game/render/fx';
import { touchAmmoAnchor } from '../src/game/ui/hud-placement';
import type { SimEvent } from '../src/game/types';

const options = { ads: 0, shoulderSide: 1, kick: { pitch: 0, yaw: 0 }, shake: [0, 0, 0] as [number, number, number], fovPunch: 0, aspect: 16 / 9 };

describe('touch firearm readout spacing', () => {
  function layout(width: number, leftHanded = false, minimized = false, dpr = 1, nativeAndroid = false) {
    const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height });
    const button = (left: number, top: number) => ({ getBoundingClientRect: () => rect(left, top, 48, 48) });
    const targets = {
      '.mobile-button.block': button(leftHanded ? 180 : width - 228, 460),
      '.mobile-button.more': button(leftHanded ? width - 116 : 68, 572),
      '.mobile-button.use': button(nativeAndroid ? (leftHanded ? width - 228 : 180) : (leftHanded ? 12 : width - 60), 572),
      '.mobile-button.attack': button(leftHanded ? 24 : width - 72, 380),
    };
    const canvas = {
      width: width * dpr, height: 632 * dpr, getBoundingClientRect: () => rect(0, 0, width, 632),
      ownerDocument: { getElementById: () => ({
        hidden: false, classList: { contains: (key: string) => key === (leftHanded ? 'left-handed' : '') || minimized && key === 'minimized' || nativeAndroid && key === 'android-dual-stick' },
        querySelector: (selector: keyof typeof targets) => targets[selector],
      }) },
    } as unknown as HTMLCanvasElement;
    return touchAmmoAnchor(canvas, (width - 28) * dpr, 608 * dpr, .8 * dpr);
  }

  it('reserves the actual control edge for each handedness and canvas pixel scale', () => {
    expect(layout(1024)).toEqual({ x: 786.4, y: 608, align: 'right' });
    expect(layout(1024, true, false, 2)).toEqual({ x: 475.2, y: 1216, align: 'left' });
  });

  it('puts the readout above the buttons when the center gap is too narrow and keeps the usual anchor when minimized', () => {
    expect(layout(390)).toEqual({ x: 362, y: 439.2, align: 'right' });
    expect(layout(390, true)).toEqual({ x: 170.4, y: 439.2, align: 'left' });
    expect(layout(1024, true, true)).toEqual({ x: 996, y: 608, align: 'right' });
  });

  it('uses the inward action edges of both Android sticks to reserve the center gap', () => {
    expect(layout(844, false, false, 2, true)).toEqual({ x: 1212.8, y: 1216, align: 'right' });
    expect(layout(844, true, false, 2, true)).toEqual({ x: 475.2, y: 1216, align: 'left' });
  });

  it('lifts the Android readout above Attack on either side when the corridor is too narrow', () => {
    expect(layout(500, false, false, 1, true)).toEqual({ x: 472, y: 359.2, align: 'right' });
    expect(layout(500, true, false, 1, true)).toEqual({ x: 24, y: 359.2, align: 'left' });
  });
});

describe('continuous tower presentation', () => {
  it('places first-person world light and tracers at the muzzle without spawning eye-level smoke', () => {
    const fx = new Fx(), bursts = vi.spyOn(fx, 'burst'), tracer = vi.spyOn(fx, 'tracer');
    const shot: Extract<SimEvent, { t: 'shot' }> = {
      t: 'shot', gun: 'service_pistol', sound: 'pistol', ox: 1, oy: 13.58, oz: 3, ex: 1, ey: 13.58, ez: 12,
      muzzle: [1.35, 13.45, 3.5], tracer: true, color: [1, .8, .5], trauma: .03, ads: true, mag: 2, magMax: 12,
    };
    handleWorldFx(fx, shot, () => 12);
    expect(fx.lights[0]).toMatchObject({ x: 1.35, y: 13.45, z: 3.5 });
    expect(tracer).toHaveBeenCalledWith(1.35, 13.45, 3.5, 1, 13.58, 12, shot.color);
    expect(bursts).toHaveBeenCalledTimes(1);
    expect(bursts).toHaveBeenCalledWith(1, 13.58, 12, 4, expect.anything());
    expect(shot).toMatchObject({ ox: 1, oy: 13.58, oz: 3 });
  });
  it.each([-48, -12, 0, 12, 48])('keeps camera eye and projection global at Y=%i', floor => {
    const grid = new Grid(-20, -20, 40, 40), local = new OrbitCamera(), camera = new TowerCamera(() => floor);
    grid.solid.fill(0);
    camera.yaw = local.yaw = .7; camera.pitch = local.pitch = .18;
    local.snap(0, 0, 0); camera.snap(0, floor, 0);
    local.update(1 / 60, 0, 0, 0, grid, options); camera.update(1 / 60, 0, floor, 0, grid, options);
    expect(camera.eye[0]).toBeCloseTo(local.eye[0]); expect(camera.eye[2]).toBeCloseTo(local.eye[2]);
    expect(camera.eye[1]).toBeCloseTo(local.eye[1] + floor);
    const a = worldToScreen(local.vp, 0, 1.5, 0, 1280, 720), b = worldToScreen(camera.vp, 0, floor + 1.5, 0, 1280, 720);
    // Float32 view matrices lose a few thousandths of a pixel at ±48 metres.
    expect(b[0]).toBeCloseTo(a[0], 2); expect(b[1]).toBeCloseTo(a[1], 2); expect(b[2]).toBe(a[2]);
  });

  it('uses local wall heights but never resets pitch/yaw/elevation across a floor change', () => {
    let floor = 0; const camera = new TowerCamera(() => floor), grid = new Grid(-20, -20, 40, 40);
    grid.solid.fill(0);
    const raycast = vi.spyOn(grid, 'raycast'); camera.yaw = 1.2; camera.pitch = .18; camera.snap(0, 0, 0);
    for (let i = 0; i < 120; i++) camera.update(1 / 60, 0, i / 10, 0, grid, options);
    const before = [...camera.eye]; floor = 12;
    camera.update(1 / 60, 0, 12, 0, grid, options);
    expect(camera.yaw).toBe(1.2); expect(camera.pitch).toBe(.18);
    expect(Math.abs(camera.eye[1] - before[1])).toBeLessThan(.11);
    expect(raycast.mock.lastCall![4]).toBeLessThan(3);
  });

  it('offsets only newly emitted local-height events, never global hit/shot positions', () => {
    const fx = new Fx(); fx.settings.particles = 1;
    fx.light(0, 2, 0, 3, [1, 1, 1], 1, 1); const existing = fx.lights[0];
    handleWorldFx(fx, { t: 'telegraph', x: 1, z: 2, kind: 'red', e: 1 } as any, () => -12);
    expect(existing.y).toBe(2); expect(fx.lights[1].y).toBe(-10); expect(fx.parts.every(p => p.y === -10)).toBe(true);
    const first = fx.parts.length;
    handleWorldFx(fx, { t: 'cast', x: 1, y: -11, z: 2, kind: 'natalie' }, () => -12);
    expect(fx.lights.at(-1)!.y).toBe(-11); expect(fx.parts.slice(first).every(p => p.y === -11)).toBe(true);
  });

  it.each([-48, -12, 12, 48])('bounces particles on floor %i instead of world zero', floor => {
    const fx = new Fx(); fx.burst(0, floor - .2, 0, 1, { speed: 0, up: 0 });
    updateFloorFx(fx, 0, floor);
    expect(fx.parts[0].y).toBeCloseTo(floor + .02);
  });
});
