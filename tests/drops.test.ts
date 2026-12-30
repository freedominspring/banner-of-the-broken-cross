import { describe, expect, it } from 'vitest';
import { HEALING_DRAUGHT_DROP, healthDropChance, healthDropValue } from '../src/game/data/drops';

describe('enemy healing drops', () => {
  it('keeps regular drops occasional and gives elites a meaningful but limited bonus', () => {
    expect(healthDropChance(false, false, 1)).toBe(HEALING_DRAUGHT_DROP.regularChance);
    expect(healthDropChance(true, false, 1)).toBe(0.2);
    expect(healthDropChance(true, true, 1)).toBe(HEALING_DRAUGHT_DROP.maxChance);
  });

  it('preserves Bread and omen scaling without exceeding the cap', () => {
    expect(healthDropChance(false, true, 1)).toBeCloseTo(0.105);
    expect(healthDropChance(true, false, 0.5)).toBeCloseTo(0.1);
    expect(healthDropChance(true, true, 4)).toBe(HEALING_DRAUGHT_DROP.maxChance);
    expect(healthDropChance(false, false, -1)).toBe(0);
  });

  it('keeps the existing pickup value and Bread bonus', () => {
    expect(healthDropValue(false)).toBe(25);
    expect(healthDropValue(true)).toBe(37.5);
  });
});
