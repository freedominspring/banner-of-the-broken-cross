import { describe, expect, it } from 'vitest';
import { drawHealthPotion } from '../src/game/render/pickup';

function sink() {
  const particles: number[][] = [], particlesAlpha: number[][] = [];
  const sink = {
    particles: { push: (...values: number[]) => particles.push(values) },
    particlesAlpha: { push: (...values: number[]) => particlesAlpha.push(values) },
  };
  return { sink, particles, particlesAlpha };
}

describe('health pickup visuals', () => {
  it('builds a layered red vial with a cork and highlight', () => {
    const r = sink(); drawHealthPotion(r.sink, 2, 0.62, -3, 4, 7);
    expect(r.particles.length).toBe(6);
    expect(r.particlesAlpha.length).toBe(6);
    expect(r.particles.some(p => p[1] > 0.95 && p[4] > 0.9)).toBe(true);
    expect(r.particlesAlpha.some(p => p[4] < 0.7 && p[5] < 0.4)).toBe(true);
  });
});
