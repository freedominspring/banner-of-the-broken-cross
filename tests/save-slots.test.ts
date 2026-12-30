import { describe, expect, it } from 'vitest';
import { BACKUP_KEY, SAVE_KEY, SAVE_SLOTS_KEY, createProfileInSlot, createSaveSlot, exportProfile, importIntoSaveSlot, importProfile, loadProfile, loadSaveSlots, loadSlotBackup, newProfile, profileSaveSlot, restoreSlotBackup, SaveSlotConflict, saveProfile, selectSaveSlot, slotBackupKey } from '../src/game/meta/save';

const memory = () => {
  const entries = new Map<string, string>();
  return { entries, getItem: (key: string) => entries.get(key) ?? null, setItem: (key: string, value: string) => { entries.set(key, value); } };
};
describe('save slots and compatibility', () => {
  it('shows a legacy profile in Slot 1 with all progress and export compatibility', () => {
    const store = memory(), original = newProfile(123);
    original.rank = 27; original.silver = 9876; original.recruits = ['aseel']; original.heroes.christian.nodes = ['existing-node']; original.codex = ['existing-entry'];
    store.setItem(SAVE_KEY, JSON.stringify(original));
    const slots = loadSaveSlots(store);
    expect(slots.active).toBe(0); expect(slots.profiles).toHaveLength(3);
    expect(slots.profiles[0]).toMatchObject({ profileId: original.profileId, rank: 27, silver: 9876, recruits: ['aseel'], codex: ['existing-entry'] });
    expect(importProfile(exportProfile(slots.profiles[0]!))?.heroes.christian.nodes).toEqual(['existing-node']);
    expect(slots.profiles.slice(1)).toEqual([null, null]);
  });
  it('creates a new empty slot without changing another profile, and autosaves only the selected slot', () => {
    const store = memory(), first = newProfile(1); first.rank = 12; first.silver = 5000; saveProfile(first, store);
    const second = createSaveSlot(1, store); second.silver = 321; saveProfile(second, store);
    let slots = loadSaveSlots(store);
    expect(slots.active).toBe(1); expect(slots.profiles[0]?.silver).toBe(5000); expect(slots.profiles[1]?.silver).toBe(321);
    expect(loadProfile(store).profileId).toBe(second.profileId);
    const selected = selectSaveSlot(0, store)!; selected.silver += 20; saveProfile(selected, store);
    slots = loadSaveSlots(store);
    expect(slots.active).toBe(0); expect(slots.profiles[0]?.silver).toBe(5020); expect(slots.profiles[1]?.silver).toBe(321);
    expect(loadProfile(store).rank).toBe(12);
  });
  it('backs up an occupied slot and makes recovery reversible', () => {
    const store = memory(), original = newProfile(5); original.stats.bestRound = 44; original.silver = 9000; saveProfile(original, store);
    const replacement = createSaveSlot(0, store); replacement.silver = 17; saveProfile(replacement, store);
    expect(loadSlotBackup(0, store)?.profileId).toBe(original.profileId);
    expect(restoreSlotBackup(0, store)).toMatchObject({ profileId: original.profileId, silver: 9000, stats: { bestRound: 44 } });
    expect(loadSlotBackup(0, store)?.silver).toBe(17);
    expect(restoreSlotBackup(0, store)?.profileId).toBe(replacement.profileId);
    expect(loadProfile(store).silver).toBe(17);
  });
  it('keeps a run from another tab in its original slot after selection changes', () => {
    const store = memory(), first = createSaveSlot(0, store), second = createSaveSlot(1, store);
    first.silver = 7654; saveProfile(first, store);
    const slots = loadSaveSlots(store);
    expect(slots.active).toBe(1); expect(slots.profiles[0]?.silver).toBe(7654);
    expect(slots.profiles[1]?.profileId).toBe(second.profileId); expect(loadProfile(store).profileId).toBe(second.profileId);
  });
  it('creates a co-op profile without changing the active Player 1 slot', () => {
    const store = memory(), first = newProfile(1); first.rank = 9; saveProfile(first, store);
    const second = createProfileInSlot(1, store); second.rank = 4; saveProfile(second, store);
    const slots = loadSaveSlots(store);
    expect(slots.active).toBe(0); expect(slots.profiles[0]?.profileId).toBe(first.profileId); expect(slots.profiles[0]?.rank).toBe(9);
    expect(slots.profiles[1]?.profileId).toBe(second.profileId); expect(loadProfile(store).profileId).toBe(first.profileId);
  });
  it('cannot autosave an orphaned profile over either its replacement or a different active slot', () => {
    const store = memory(), stale = createSaveSlot(0, store);
    const replacement = createSaveSlot(0, store), other = createSaveSlot(1, store);
    const before = [...store.entries];
    stale.silver = 7654;
    expect(() => saveProfile(stale, store)).toThrow(SaveSlotConflict);
    expect([...store.entries]).toEqual(before);
    expect(loadSaveSlots(store).profiles[0]?.profileId).toBe(replacement.profileId);
    expect(loadProfile(store).profileId).toBe(other.profileId);
  });
  it('uses the committed slot when the legacy mirror write fails during slot selection', () => {
    const store = memory(), a = createSaveSlot(0, store), b = createSaveSlot(1, store);
    const originalSet = store.setItem;
    store.setItem = (key, value) => {
      if (key === SAVE_KEY) throw new Error('Legacy mirror unavailable');
      originalSet(key, value);
    };
    expect(selectSaveSlot(0, store)?.profileId).toBe(a.profileId);
    expect(JSON.parse(store.getItem(SAVE_KEY)!).profileId).toBe(b.profileId);
    expect(loadSaveSlots(store).profiles.map(p => p?.profileId)).toEqual([a.profileId, b.profileId, undefined]);
    const loaded = loadProfile(store);
    expect(loaded.profileId).toBe(a.profileId);
    loaded.rank = 8;
    saveProfile(loaded, store);
    expect(loadProfile(store).rank).toBe(8);
  });
  it('preserves the first autosave of a pre-slot profile without a stored ID', () => {
    const store = memory(), { profileId: _oldId, ...legacy } = newProfile(1);
    store.setItem(SAVE_KEY, JSON.stringify(legacy));
    const loaded = loadProfile(store);
    expect(loadProfile(store).profileId).toBe(loaded.profileId);
    loaded.rank = 8;
    saveProfile(loaded, store);
    expect(loadSaveSlots(store).profiles[0]).toMatchObject({ profileId: loaded.profileId, rank: 8 });
  });
  it('backs up and imports only into the explicitly reviewed slot', () => {
    const store = memory(), destination = createSaveSlot(0, store), other = createSaveSlot(2, store);
    destination.rank = 12;
    saveProfile(destination, store);
    expect(profileSaveSlot(destination.profileId, store)).toBe(0);
    const imported = newProfile(2);
    imported.rank = 30;
    importIntoSaveSlot(0, destination.profileId, importProfile(exportProfile(imported))!, store);
    const slots = loadSaveSlots(store);
    expect(slots.active).toBe(2);
    expect(slots.profiles[0]).toMatchObject({ profileId: imported.profileId, rank: 30 });
    expect(loadSlotBackup(0, store)).toMatchObject({ profileId: destination.profileId, rank: 12 });
    expect(loadProfile(store).profileId).toBe(other.profileId);
  });
  it('refuses duplicate imports and destinations replaced after review without writing either slot', () => {
    const store = memory(), first = createSaveSlot(0, store), reviewed = createSaveSlot(1, store);
    const beforeDuplicate = [...store.entries];
    expect(() => importIntoSaveSlot(1, reviewed.profileId, first, store)).toThrow('another save slot');
    expect([...store.entries]).toEqual(beforeDuplicate);
    const replacement = createSaveSlot(1, store), beforeStale = [...store.entries];
    expect(() => importIntoSaveSlot(1, reviewed.profileId, newProfile(), store)).toThrow('save slot changed');
    expect([...store.entries]).toEqual(beforeStale);
    expect(loadProfile(store).profileId).toBe(replacement.profileId);
  });
  it('preserves the previous backup when an import fails to commit', () => {
    const store = memory(), original = createSaveSlot(0, store), replacement = createSaveSlot(0, store);
    const originalSet = store.setItem;
    store.setItem = (key, value) => {
      if (key === SAVE_SLOTS_KEY) throw new Error('Slot storage unavailable');
      originalSet(key, value);
    };
    expect(() => importIntoSaveSlot(0, replacement.profileId, newProfile(), store)).toThrow('Slot storage unavailable');
    expect(loadProfile(store).profileId).toBe(replacement.profileId);
    expect(loadSlotBackup(0, store)?.profileId).toBe(original.profileId);
  });
  it('backs up corrupt slot metadata and recovers the original profile', () => {
    const store = memory(), p = newProfile(1); p.rank = 8;
    store.setItem(SAVE_KEY, JSON.stringify(p)); store.setItem(SAVE_SLOTS_KEY, '{bad');
    expect(loadSaveSlots(store).profiles[0]?.rank).toBe(8);
    expect(store.getItem(`${SAVE_SLOTS_KEY}.bak`)).toBe('{bad');
    store.setItem(SAVE_KEY, '{bad-profile'); loadSaveSlots(store);
    expect(store.getItem(BACKUP_KEY)).toBe('{bad-profile');
    store.setItem(slotBackupKey(0), '{broken'); expect(loadSlotBackup(0, store)).toBeNull();
  });
  it('rejects empty or invalid slot selection without changing storage', () => {
    const store = memory(); saveProfile(newProfile(1), store); const before = [...store.entries];
    for (const slot of [-1, 1.5, 3, Number.NaN]) {
      expect(selectSaveSlot(slot, store)).toBeNull(); expect(() => createSaveSlot(slot, store)).toThrow('Invalid save slot');
      expect(restoreSlotBackup(slot, store)).toBeNull();
    }
    expect(selectSaveSlot(2, store)).toBeNull(); expect([...store.entries]).toEqual(before);
  });
});
