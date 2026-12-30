import { describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const { nativeTestStorage, instanceStorage, setNativeUserData } = createRequire(import.meta.url)('../desktop-native/instance.cjs');
const payload = resolve('synthetic-runtime'), app = join(payload, 'resources', 'app'), qa = resolve('synthetic-qa-root');
const files = { lstatSync: () => ({ isDirectory: () => true }), realpathSync: (path: string) => resolve(path), existsSync: () => false };
describe('native QA profile boundary (pure simulated metadata)', () => {
  it('uses a fresh sibling QA root, not a distributable runtime folder', () => {
    expect(nativeTestStorage(app, qa, 123, files)).toBe(join(qa, 'banner-native-test-123'));
    expect(nativeTestStorage(app, undefined, 123, files)).toBe(join(tmpdir(), 'banner-native-test-123'));
  });
  it.each([payload, app, join(payload, 'build'), join(app, 'build')])('refuses a profile root inside payload %s', root => {
    expect(() => nativeTestStorage(app, root, 123, files)).toThrow('outside the packaged runtime');
  });
  it.each(['', 'relative'])('refuses ambiguous explicit roots (%j)', root => {
    expect(() => nativeTestStorage(app, root, 123, files)).toThrow('absolute');
  });
  it('refuses occupied or linked roots without creating, deleting or modifying anything', () => {
    expect(() => nativeTestStorage(app, qa, 123, { ...files, existsSync: () => true })).toThrow('already exists');
    expect(() => nativeTestStorage(app, qa, 123, { ...files, realpathSync: () => resolve('elsewhere') })).toThrow('linked');
  });
  it('does not alter primary or secondary production storage identities', () => {
    expect(instanceStorage('LOCAL', 'primary')).toBe(join('LOCAL', 'com.barbelo.horde', 'NativeDesktop'));
    expect(instanceStorage('LOCAL', 'copy-123')).toBe(join('LOCAL', 'com.barbelo.horde', 'Instances', 'copy-123', 'NativeDesktop'));
  });
  it('uses the same startup helper as main: fresh nonrecursive mkdir precedes Electron setPath', () => {
    const data = nativeTestStorage(app, qa, 123, files), order: string[] = [];
    let exists = false;
    const mkdirSync = vi.fn((folder: string, ...options: unknown[]) => {
      expect(folder).toBe(data); expect(options).toEqual([]); exists = true; order.push('mkdir');
    });
    const electron = { setPath: vi.fn((key: string, folder: string) => {
      expect(exists).toBe(true); expect(key).toBe('userData'); expect(folder).toBe(data); order.push('setPath');
    }) };
    setNativeUserData(electron, data, true, { ...files, mkdirSync });
    expect(order).toEqual(['mkdir', 'setPath']); expect(mkdirSync).toHaveBeenCalledTimes(1); expect(electron.setPath).toHaveBeenCalledTimes(1);
  });
  it('refuses an EEXIST race before setPath without adopting or overwriting the folder', () => {
    const data = nativeTestStorage(app, qa, 123, files), electron = { setPath: vi.fn() };
    const collision = Object.assign(new Error('synthetic existing leaf'), { code: 'EEXIST' });
    const mkdirSync = vi.fn(() => { throw collision; });
    expect(() => setNativeUserData(electron, data, true, { ...files, mkdirSync })).toThrow(collision);
    expect(mkdirSync).toHaveBeenCalledTimes(1); expect(electron.setPath).not.toHaveBeenCalled();
  });
  it('preserves production startup: setPath remains at its old point and no early mkdir is added', () => {
    const data = instanceStorage('LOCAL', 'primary'), electron = { setPath: vi.fn() }, mkdirSync = vi.fn();
    setNativeUserData(electron, data, false, { ...files, mkdirSync });
    expect(mkdirSync).not.toHaveBeenCalled(); expect(electron.setPath).toHaveBeenCalledWith('userData', data);
  });
});
