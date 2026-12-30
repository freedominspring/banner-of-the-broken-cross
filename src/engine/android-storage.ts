/** Synchronous native durability for this offline app's own game keys only.
 * Keep the original WebView storage as a compatibility mirror; never clear it
 * during migration or import an older mirror over occupied native saves. */
export interface AndroidStorageBridge {
  readStorage(): string;
  initializeStorage(legacy: string): boolean;
  writeStorage(key: string, value: string): boolean;
  removeStorage(key: string): boolean;
  clearStorage(): boolean;
}
export const androidStorageKey = (key: string) => key.startsWith('barbelo.') && key.length <= 200 && !/[\u0000-\u001f]/.test(key);
function snapshot(text: string) {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw Error('Invalid native save snapshot. Existing saves are retained.'); }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid native save snapshot. Existing saves are retained.');
  const data = raw as { initialized?: unknown; values?: unknown };
  if (typeof data.initialized !== 'boolean' || !data.values || typeof data.values !== 'object' || Array.isArray(data.values))
    throw Error('Invalid native save snapshot. Existing saves are retained.');
  const values = new Map<string, string>();
  for (const [key, value] of Object.entries(data.values)) {
    if (!androidStorageKey(key) || typeof value !== 'string' || value.length > 16 * 1024 * 1024) throw Error('Invalid native save entry. Existing saves are retained.');
    values.set(key, value);
  }
  if (!data.initialized && values.size) throw Error('Uninitialized native save contains data. Existing saves are retained.');
  return { initialized: data.initialized, values };
}
export function installAndroidStorage(candidate: Partial<AndroidStorageBridge>, suppliedStore?: Storage, suppliedPrototype?: object): (() => void) | undefined {
  if (!['readStorage', 'initializeStorage', 'writeStorage', 'removeStorage', 'clearStorage'].every(method => typeof candidate[method as keyof AndroidStorageBridge] === 'function')) return;
  const bridge = candidate as AndroidStorageBridge, store = suppliedStore ?? window.localStorage;
  const prototype = suppliedPrototype ?? Object.getPrototypeOf(store);
  const names = ['getItem', 'setItem', 'removeItem', 'clear', 'key', 'length'] as const;
  const originals = new Map(names.map(name => [name, Object.getOwnPropertyDescriptor(prototype, name)!]));
  if (names.some(name => !originals.get(name)?.configurable)) throw Error('Native save adapter cannot attach. Existing saves are retained.');
  const call = (name: Exclude<typeof names[number], 'length'>, target: Storage, ...args: unknown[]) => originals.get(name)!.value.apply(target, args);
  const originalLength = (target: Storage) => originals.get('length')!.get!.call(target) as number;
  let saved = snapshot(bridge.readStorage());
  if (!saved.initialized) {
    const legacy: Record<string, string> = Object.create(null);
    for (let i = 0; i < originalLength(store); i++) {
      const key = call('key', store, i) as string | null;
      if (key?.startsWith('barbelo.')) {
        if (!androidStorageKey(key)) throw Error('Legacy save key cannot migrate safely. Existing saves are retained.');
        const value = call('getItem', store, key); if (typeof value === 'string') legacy[key] = value;
      }
    }
    if (!bridge.initializeStorage(JSON.stringify(legacy))) throw Error('Native save migration could not commit. Existing saves are retained.');
    saved = snapshot(bridge.readStorage());
    if (!saved.initialized) throw Error('Native save migration did not verify. Existing saves are retained.');
  }
  const cache = saved.values;
  const validateKey = (key: string) => { if (key.startsWith('barbelo.') && !androidStorageKey(key)) throw Error('Invalid Android game save key. Existing saves are retained.'); };
  const requireCommit = (success: boolean) => { if (!success) throw Error('Save could not be written to the Android device. Export your profile and free storage.'); };
  const keys = () => {
    const result: string[] = [];
    for (let i = 0; i < originalLength(store); i++) { const key = call('key', store, i); if (typeof key === 'string' && !androidStorageKey(key)) result.push(key); }
    return [...result, ...cache.keys()];
  };
  const wrappers: Record<string, PropertyDescriptor> = {
    getItem: { value: function(this: Storage, input: string) { const key = String(input); return this === store && androidStorageKey(key) ? cache.get(key) ?? null : call('getItem', this, key); } },
    setItem: { value: function(this: Storage, input: string, raw: string) {
      const key = String(input), value = String(raw);
      if (this === store) validateKey(key);
      if (this !== store || !androidStorageKey(key)) return call('setItem', this, key, value);
      requireCommit(bridge.writeStorage(key, value)); cache.set(key, value);
      try { call('setItem', this, key, value); } catch { /* Durable native copy is authoritative, including WebView quota errors. */ }
    } },
    removeItem: { value: function(this: Storage, input: string) {
      const key = String(input); if (this === store) validateKey(key);
      if (this !== store || !androidStorageKey(key)) return call('removeItem', this, key);
      requireCommit(bridge.removeStorage(key)); cache.delete(key);
      try { call('removeItem', this, key); } catch { /* Native absence prevents stale WebView resurrection. */ }
    } },
    clear: { value: function(this: Storage) {
      if (this !== store) return call('clear', this);
      requireCommit(bridge.clearStorage()); cache.clear(); call('clear', this);
    } },
    key: { value: function(this: Storage, index: number) { return this === store ? keys()[index >>> 0] ?? null : call('key', this, index); } },
    length: { get: function(this: Storage) { return this === store ? keys().length : originalLength(this); } },
  };
  const restore = () => { for (const name of names) Object.defineProperty(prototype, name, originals.get(name)!); };
  try { for (const name of names) Object.defineProperty(prototype, name, { ...originals.get(name), ...wrappers[name] }); }
  catch (error) { restore(); throw error; }
  return restore;
}
