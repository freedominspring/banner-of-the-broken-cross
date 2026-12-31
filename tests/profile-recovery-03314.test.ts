import { describe, it, afterEach, expect, vi } from 'vitest';
import { newProfile, exportProfile, importProfile } from '../src/game/meta/save';
import { CodexBook } from '../src/game/codex';
import { copyProfileCode } from '../src/game/ui/profile-export';
import { Sim } from '../src/game/sim';

afterEach(() => vi.unstubAllGlobals());

describe('private discoveries and large export recovery', () => {
  it('keeps anonymous discoveries out of separate profiles and training out of the save', () => {
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { getItem: () => '["codex_enemy_orc_grunt"]', setItem });
    const p = newProfile(), other = newProfile();
    const anon = CodexBook.forProfile(), first = CodexBook.forProfile(p);
    expect(anon.unlocked.has('codex_enemy_orc_grunt')).toBe(true);
    expect(first.unlocked.size).toBe(0);
    first.handle({ t: 'spawn', e: 3, id: 'orc_grunt' });
    p.codex = [...first.unlocked];
    expect(CodexBook.forProfile(other).unlocked.size).toBe(0);
    const training = CodexBook.forProfile(p, true);
    training.enterZone('bw');
    expect(training.unlocked.size).toBeGreaterThan(p.codex.length);
    expect(importProfile(exportProfile(p))?.codex).toEqual(['codex_enemy_orc_grunt']);
    expect(setItem).not.toHaveBeenCalled();
  });
  it('detects a refused clipboard and can still import the complete long text', async () => {
    const p = newProfile();
    p.codex = Array.from({ length: 20000 }, (_, i) => 'codex_feature_long_record_' + i);
    const code = exportProfile(p);
    expect(code.length).toBeGreaterThan(400000);
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn(async (text: string) => {
      if (text.length > 400000) throw Error('refused');
    }) } });
    expect(await copyProfileCode(code)).toBe(false);
    expect(await copyProfileCode(exportProfile(newProfile()))).toBe(true);
    expect(importProfile(code)?.profileId).toEqual(p.profileId);
    expect(importProfile(code.slice(0, 120))).toBeNull();
    vi.stubGlobal('navigator', {});
    expect(await copyProfileCode(code)).toBe(false);
  });
  it('only reports weapon changes for the affected player', () => {
    class Probe extends Sim { sample() { this.finishStep(); } }
    const sim = new Probe({ hero: 'christian', seed: 9 });
    const changed = vi.fn();
    sim.onWeaponStateChanged = changed;
    sim.sample(); changed.mockClear();
    sim.sample(); expect(changed).not.toHaveBeenCalled();
    sim.player.spoils[0] = { inventoryUid: 'test', durability: 1, tier: 1 } as any;
    sim.sample(); expect(changed).toHaveBeenCalledExactlyOnceWith(sim.player);
    changed.mockClear(); sim.sample(); expect(changed).not.toHaveBeenCalled();
    sim.player.spoils[0]!.durability = .8;
    sim.sample(); expect(changed).toHaveBeenCalledExactlyOnceWith(sim.player);
  });
});
