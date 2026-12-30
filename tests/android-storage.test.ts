import { afterEach, describe, expect, it } from 'vitest';
import { androidStorageKey, installAndroidStorage, type AndroidStorageBridge } from '../src/engine/android-storage';

class MemoryStorage {
  data = new Map<string, string>(); failMirror = false;
  get length() { return this.data.size; }
  key(index: number) { return [...this.data.keys()][index] ?? null; }
  getItem(key: string) { return this.data.get(String(key)) ?? null; }
  setItem(key: string, value: string) { if (this.failMirror) throw Error('quota'); this.data.set(String(key), String(value)); }
  removeItem(key: string) { this.data.delete(String(key)); }
  clear() { this.data.clear(); }
}
class Bridge implements AndroidStorageBridge {
  initialized = false; data = new Map<string, string>(); refuse = false; migrations = 0;
  readStorage() { return JSON.stringify({ initialized: this.initialized, values: Object.fromEntries(this.data) }); }
  initializeStorage(legacy: string) {
    if (this.refuse) return false;
    if (!this.initialized) { this.data = new Map(Object.entries(JSON.parse(legacy))); this.initialized = true; this.migrations++; }
    return true;
  }
  writeStorage(key: string, value: string) { if (this.refuse) return false; this.data.set(key, value); return true; }
  removeStorage(key: string) { if (this.refuse) return false; this.data.delete(key); return true; }
  clearStorage() { if (this.refuse) return false; this.data.clear(); return true; }
}
let restore: (() => void) | undefined;
const attach = (bridge: Partial<AndroidStorageBridge>, store = new MemoryStorage()) => {
  restore = installAndroidStorage(bridge, store as unknown as Storage, MemoryStorage.prototype); return store;
};
afterEach(() => { restore?.(); restore = undefined; });
describe('Android synchronous, game-only save storage', () => {
  it('imports all legacy game keys once without clearing WebView or unrelated data', () => {
    const web = new MemoryStorage(), bridge = new Bridge();
    web.setItem('barbelo.profile', '{"silver":47}'); web.setItem('barbelo.profile.bak', 'backup'); web.setItem('other', 'keep');
    attach(bridge, web);
    expect(bridge.migrations).toBe(1); expect([...bridge.data.keys()]).toEqual(['barbelo.profile', 'barbelo.profile.bak']);
    expect(web.data.get('barbelo.profile')).toBe('{"silver":47}'); expect(web.getItem('other')).toBe('keep');
    restore!(); attach(bridge, web); expect(bridge.migrations).toBe(1);
  });
  it('retains the latest actual profile and settings when the WebView mirror disappears on update', () => {
    const bridge = new Bridge(), web = attach(bridge);
    const profile = JSON.stringify({ gold: 29, heroes: { christian: { silver: 83 } }, campaign: { checkpoint: 'scene-4' } });
    web.setItem('barbelo.profile', profile); web.setItem('barbelo.graphics', 'lowest'); restore!();
    const updated = attach(bridge, new MemoryStorage());
    expect(updated.getItem('barbelo.profile')).toBe(profile); expect(updated.getItem('barbelo.graphics')).toBe('lowest');
    expect(bridge.migrations).toBe(1); expect(updated.length).toBe(2);
  });
  it('native saves beat stale mirrors, including deleted keys and a native clear', () => {
    const bridge = new Bridge(), web = attach(bridge);
    web.setItem('barbelo.profile', 'new'); web.setItem('barbelo.old-slot', 'old'); web.removeItem('barbelo.old-slot'); restore!();
    web.data.set('barbelo.profile', 'stale'); web.data.set('barbelo.old-slot', 'resurrect'); attach(bridge, web);
    expect(web.getItem('barbelo.profile')).toBe('new'); expect(web.getItem('barbelo.old-slot')).toBeNull();
    web.clear(); restore!(); web.data.set('barbelo.profile', 'stale-again'); attach(bridge, web);
    expect(web.getItem('barbelo.profile')).toBeNull(); expect(web.length).toBe(0);
  });
  it('enumerates native keys once, hides stale keys, and preserves unrelated/session storage', () => {
    const bridge = new Bridge(), web = new MemoryStorage(), session = new MemoryStorage();
    bridge.initialized = true; bridge.data.set('barbelo.native-only', 'yes'); web.data.set('barbelo.stale', 'no'); web.data.set('other', 'keep');
    attach(bridge, web); session.setItem('barbelo.profile', 'session'); web.setItem('other', 'changed');
    expect(web.length).toBe(2); expect([web.key(0), web.key(1), web.key(2)]).toEqual(['other', 'barbelo.native-only', null]);
    expect(session.getItem('barbelo.profile')).toBe('session'); expect(session.length).toBe(1); expect(bridge.data.has('other')).toBe(false);
  });
  it.each(['write', 'remove', 'clear'])('rejects a failed %s before mutating the acknowledged save or mirror', operation => {
    const bridge = new Bridge(), web = attach(bridge); web.setItem('barbelo.profile', 'private-profile'); bridge.refuse = true;
    const attempt = () => operation === 'write' ? web.setItem('barbelo.profile', 'replacement') : operation === 'remove' ? web.removeItem('barbelo.profile') : web.clear();
    expect(attempt).toThrow('Save could not be written'); expect(attempt).not.toThrow('private-profile');
    expect(web.getItem('barbelo.profile')).toBe('private-profile'); expect(web.data.get('barbelo.profile')).toBe('private-profile'); expect(bridge.data.get('barbelo.profile')).toBe('private-profile');
  });
  it('continues after a WebView quota error only when the native write already committed', () => {
    const bridge = new Bridge(), web = attach(bridge); web.failMirror = true;
    expect(() => web.setItem('barbelo.profile', 'durable')).not.toThrow();
    expect(web.getItem('barbelo.profile')).toBe('durable'); expect(bridge.data.get('barbelo.profile')).toBe('durable'); expect(web.data.has('barbelo.profile')).toBe(false);
  });
  it('restores the original prototype descriptors', () => {
    const originals = Object.getOwnPropertyDescriptors(MemoryStorage.prototype), web = attach(new Bridge());
    web.setItem('barbelo.profile', 'saved'); restore!(); restore = undefined;
    expect(Object.getOwnPropertyDescriptors(MemoryStorage.prototype)).toEqual(originals);
  });
  it.each(['{}', '{"initialized":false,"values":[]}', '{"initialized":true,"values":{"not-game":"x"}}', '{"initialized":true,"values":{"barbelo.bad":42}}'])('refuses malformed native data without erasing the legacy profile (%s)', raw => {
    const bridge = new Bridge(), web = new MemoryStorage(); web.setItem('barbelo.profile', 'keep'); bridge.readStorage = () => raw;
    expect(() => attach(bridge, web)).toThrow('Existing saves are retained'); expect(web.getItem('barbelo.profile')).toBe('keep'); expect(bridge.migrations).toBe(0);
  });
  it('refuses a failed migration without altering the original methods or data', () => {
    const bridge = new Bridge(), web = new MemoryStorage(); web.setItem('barbelo.profile', 'keep'); bridge.refuse = true;
    const getter = MemoryStorage.prototype.getItem;
    expect(() => attach(bridge, web)).toThrow('could not commit'); expect(MemoryStorage.prototype.getItem).toBe(getter); expect(web.getItem('barbelo.profile')).toBe('keep');
  });
  it('does nothing for older partial bridges, including non-Android environments', () => {
    expect(installAndroidStorage({})).toBeUndefined(); expect(installAndroidStorage({ readStorage: () => '{}' })).toBeUndefined();
  });
  it('rejects invalid namespaced writes instead of silently using the non-durable mirror', () => {
    const bridge = new Bridge(), web = attach(bridge);
    expect(() => web.setItem('barbelo.bad\n', 'x')).toThrow('Invalid Android game save key');
    expect(() => web.removeItem('barbelo.bad\n')).toThrow('Invalid Android game save key');
    expect(web.data.size).toBe(0); expect(bridge.data.size).toBe(0);
  });
  it('does not expose malformed private JSON in errors or replace an occupied uninitialized save', () => {
    const bridge = new Bridge(); bridge.readStorage = () => '{"private-profile":broken';
    expect(() => attach(bridge)).toThrow('Existing saves are retained'); expect(() => attach(bridge)).not.toThrow('private-profile');
    bridge.readStorage = () => '{"initialized":false,"values":{"barbelo.profile":"keep"}}';
    expect(() => attach(bridge)).toThrow('contains data'); expect(bridge.migrations).toBe(0);
  });
  it.each(['other', 'barbelo.x\n', 'barbelo.' + 'x'.repeat(193)])('rejects unsafe/non-game native keys (%s)', key => expect(androidStorageKey(key)).toBe(false));
  it('accepts namespaced keys up to the exact native limit', () => expect(androidStorageKey('barbelo.' + 'x'.repeat(192))).toBe(true));
});
