import { describe, expect, it } from 'vitest';
import { tallyNumber } from '../src/game/ui/horde-debrief';

describe('Horde tally animation', () => {
  it('keeps zero at zero and counts a single kill visibly before completion', () => {
    expect(tallyNumber(0, 70, 100)).toBe(0);
    expect(tallyNumber(1, 0, 100)).toBe(0);
    expect(tallyNumber(1, 70, 100)).toBe(1);
  });

  it('counts large amounts in increasing integers and finishes at the exact value', () => {
    const tally = Array.from({ length: 102 }, (_, time) => tallyNumber(12789, time, 100));
    expect(tally[0]).toBe(0);
    expect(tally.at(-1)).toBe(12789);
    expect(tally[45]).toBeGreaterThan(0);
    expect(tally[45]).toBeLessThan(12789);
    expect(tally.every((n, i) => Number.isInteger(n) && n >= (tally[i - 1] ?? 0))).toBe(true);
  });
});
