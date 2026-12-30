import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { browserReleaseVersion, compareVersions, syncBrowserFiles } from '../scripts/windows-browser-sync.mjs';
// Like sprites.test.ts, avoid injecting Node globals into the browser tsconfig.
const { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } = await import('node:' + 'fs') as {
  mkdirSync(path: string, options: { recursive: boolean }): void; mkdtempSync(prefix: string): string;
  readFileSync(path: string | URL, encoding: string): string; writeFileSync(path: string, content: string): void;
  rmSync(path: string, options: { recursive: boolean; force: boolean }): void;
  statSync(path: string): { ino: number; mtimeMs: number }; utimesSync(path: string, atime: Date, mtime: Date): void;
};
const { tmpdir } = await import('node:' + 'os') as { tmpdir(): string };
const { basename, dirname, join, resolve } = await import('node:' + 'path') as {
  basename(path: string): string; dirname(path: string): string; join(...parts: string[]): string; resolve(...parts: string[]): string;
};

let sandbox: string;
beforeEach(() => { sandbox = mkdtempSync(join(tmpdir(), 'barbelo-browser-sync-test-')); });
afterEach(() => {
  if (dirname(resolve(sandbox)) !== resolve(tmpdir()) || !basename(sandbox).startsWith('barbelo-browser-sync-test-')) throw new Error('Unsafe test cleanup');
  rmSync(sandbox, { recursive: true, force: true });
});
const put = (file: string, content: string) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, content); };

describe('in-place Windows updates', () => {
  it('compares release numbers numerically, including multi-digit minor/patch values', () => {
    expect(compareVersions('0.11.2', '0.9.9')).toBeGreaterThan(0);
    expect(compareVersions('0.11.2', '0.11.10')).toBeLessThan(0);
    expect(compareVersions('1.0.0', '0.999.999')).toBeGreaterThan(0);
    expect(compareVersions('0.11.2', '0.11.2')).toBe(0);
  });
  it.each(['1.2', 'v1.2.3', '1.2.3-beta', '01.2.3', '1.2.9007199254740992'])('rejects malformed installed version %s', value => {
    expect(() => compareVersions(value, '1.2.3')).toThrow('Invalid release version');
  });
  it('recognizes legacy browser installs and validates recorded releases', () => {
    expect(browserReleaseVersion(sandbox)).toBeNull();
    put(join(sandbox, 'version.json'), JSON.stringify({ product: 'Banner of the Broken Cross', version: '0.11.2' }));
    expect(browserReleaseVersion(sandbox)).toBe('0.11.2');
    put(join(sandbox, 'version.json'), JSON.stringify({ product: 'Other app', version: '0.11.2' }));
    expect(() => browserReleaseVersion(sandbox)).toThrow('Unexpected browser release product');
  });
  it('copies only changed files, preserves unrelated user files and normalizes unchanged dates', () => {
    const source = join(sandbox, 'source'), target = join(sandbox, 'installed');
    put(join(source, 'assets/unchanged.bin'), 'unchanged'); put(join(source, 'assets/changed.bin'), 'new data');
    put(join(source, 'index.html'), 'new index');
    put(join(target, 'assets/unchanged.bin'), 'unchanged'); put(join(target, 'assets/changed.bin'), 'old data');
    put(join(target, 'my-save.json'), 'keep me');
    const stamp = new Date('2020-01-02T00:00:00Z'); utimesSync(join(source, 'assets/unchanged.bin'), stamp, stamp);
    const inode = statSync(join(target, 'assets/unchanged.bin')).ino;
    expect(syncBrowserFiles(source, target)).toEqual({ copied: 2, unchanged: 1 });
    expect(readFileSync(join(target, 'my-save.json'), 'utf8')).toBe('keep me');
    expect(readFileSync(join(target, 'assets/changed.bin'), 'utf8')).toBe('new data');
    expect(statSync(join(target, 'assets/unchanged.bin')).ino).toBe(inode);
    expect(statSync(join(target, 'assets/unchanged.bin')).mtimeMs).toBe(stamp.getTime());
    expect(syncBrowserFiles(source, target)).toEqual({ copied: 0, unchanged: 3 });
  });
  it('does not treat equal-size different-content assets as unchanged', () => {
    const source = join(sandbox, 'source'), target = join(sandbox, 'installed');
    put(join(source, 'asset.txt'), 'AAAA'); put(join(target, 'asset.txt'), 'BBBB');
    expect(syncBrowserFiles(source, target)).toEqual({ copied: 1, unchanged: 0 });
    expect(readFileSync(join(target, 'asset.txt'), 'utf8')).toBe('AAAA');
  });
  it('aligns combined and pinned standalone setup with Oct14 ownership policy', () => {
    const read = (file: string) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    const combined = read('scripts/windows-installer.nsi'), desktop = read('src-tauri/windows/installer.nsi.hbs');
    const policy = read('scripts/install-policy.nsh'), safety = read('scripts/install-ownership.cs');
    const config = JSON.parse(read('src-tauri/tauri.conf.json'));
    expect(combined).toContain('!include "${OWNERSHIP_INCLUDE}"');
    expect(desktop).toContain('!include "${OWNERSHIP_INCLUDE}"');
    expect(desktop).toContain('tauri-cli-v2.12.1');
    expect(desktop).toContain('BANNER_DESKTOP_MANIFEST');
    expect(desktop).toContain('!define BUNDLEID "{{bundle_id}}"');
    for (const choice of ['"Upgrade"', '"Install a separate second copy"', '"Uninstall"']) expect(policy).toContain(choice);
    expect(policy).toContain('Call BannerRemove');
    expect(policy).toContain('/MODE=$Mode /INSTANCE=$InstanceId /D=$DesktopRoot');
    expect(policy).toContain('SectionSetFlags ${SEC_DESKTOP} $ExistingDesktop');
    expect(policy).toContain('SectionSetFlags ${SEC_BROWSER} $ExistingBrowser');
    expect(policy).toContain('Source Code (retained on uninstall)');
    for (const callback of ['BannerMaintenance', 'BannerSource']) {
      const body = policy.match(new RegExp(`Function ${callback}\\r?\\n([\\s\\S]*?)FunctionEnd`))?.[1];
      expect(body).toMatch(/nsDialogs::Create 1018\s+Pop \$0\s+\$\{If} \$0 == "error"/);
      expect(body).toMatch(/SetErrorLevel 12\s+Quit\s+\$\{EndIf}/);
    }
    expect(policy).not.toMatch(/(?:RMDir|RmDir)\s+\/r\b/i);
    expect(policy).not.toContain('$APPDATA\\${BUNDLEID}');
    expect(safety).toContain('Locally modified file preserved; upgrade refused');
    expect(safety).toContain('Reparse point / symlink rejected');
    expect(safety).toContain('Legacy ownership is unavailable.');
    expect(safety).toContain('Hash(p)==S(f,"sha256")');
    expect(policy).not.toContain('ExecutionPolicy');
    expect(config.bundle.windows.allowDowngrades).toBe(false);
    expect(config.bundle.windows.nsis.template).toBe('windows/installer.nsi.hbs');
    expect(read('scripts/installer-smoke.mjs')).toContain('scripts/windows-installer.nsi');
  });
});
