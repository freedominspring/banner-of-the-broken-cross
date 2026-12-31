import { afterEach, describe, expect, it, vi } from 'vitest';
import { exportProfile, type Profile } from '../src/game/meta/save';
const { createRequire } = await import('node:' + 'module') as { createRequire(url: string): (name: string) => any };
const require = createRequire(import.meta.url);
const { exportProfileFile, saveBeforeClose } = require('../desktop-native/migration.cjs');
const { mousePoint } = require('../desktop-native/keys.cjs');
const fs = require('node:fs'), path = require('node:path');
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('maps signed client mouse positions through the same DPI conversion for wheels and clicks', () => {
  expect(mousePoint((300 << 16) | 600, 1.5)).toEqual({ x: 400, y: 200 });
  expect(mousePoint((-120 << 16) | 0xffec, 2)).toEqual({ x: -10, y: -60 });
});

describe('native close save guard', () => {
  it.each(['match', 'hub'])('leaves the game open after %s save refusal', async failed => {
    const stop = vi.fn(() => failed !== 'match'), saveBeforeExit = vi.fn(async () => failed !== 'hub'), close = vi.fn();
    vi.stubGlobal('window', { __game: { stop }, __hub: { saveBeforeExit, close } });
    expect(await saveBeforeClose()).toBe(false);
    expect(saveBeforeExit).toHaveBeenCalledTimes(failed === 'match' ? 0 : 1);
    expect(close).not.toHaveBeenCalled();
  });
  it('propagates save errors and allows a later successful retry', async () => {
    const close = vi.fn(), saveBeforeExit = vi.fn().mockRejectedValueOnce(new Error('full')).mockResolvedValueOnce(true);
    vi.stubGlobal('window', { __hub: { saveBeforeExit, close } });
    await expect(saveBeforeClose()).rejects.toThrow('full');
    expect(close).not.toHaveBeenCalled();
    expect(await saveBeforeClose()).toBe(true);
    expect(close).toHaveBeenCalledOnce();
  });
});

describe('native portable profile export', () => {
  const code = exportProfile({ name: 'Test \u2605' } as unknown as Profile);
  it('rejects corrupt codes before showing the picker and leaves cancellation harmless', async () => {
    const dialog = { showSaveDialog: vi.fn(async () => ({ canceled: true })) };
    const write = vi.spyOn(fs.promises, 'writeFile').mockResolvedValue(undefined);
    for (const invalid of ['hello', code + '\nBAD', code.replace(/\.[^.]+\./, '.bad.'), null])
      await expect(exportProfileFile(invalid, dialog)).rejects.toThrow('Invalid Banner profile');
    expect(dialog.showSaveDialog).not.toHaveBeenCalled();
    expect(await exportProfileFile(code, dialog)).toBe(false);
    expect(write).not.toHaveBeenCalled();
  });
  it('writes only a new picker-selected .txt file and protects prior exports', async () => {
    const filePath = path.resolve('mock-profile.txt');
    const write = vi.spyOn(fs.promises, 'writeFile').mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce({ code: 'EEXIST' });
    const dialog = { showSaveDialog: vi.fn().mockResolvedValueOnce({ filePath: filePath + '.exe' }).mockResolvedValue({ filePath }) };
    await expect(exportProfileFile(code, dialog)).rejects.toThrow('.txt');
    expect(write).not.toHaveBeenCalled();
    expect(await exportProfileFile(code, dialog)).toBe(true);
    expect(write).toHaveBeenCalledWith(filePath, code, { flag: 'wx', encoding: 'utf8', flush: true });
    await expect(exportProfileFile(code, dialog)).rejects.toThrow('preserve');
  });
});
