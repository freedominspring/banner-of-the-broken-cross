import { beforeEach, describe, expect, it, vi } from 'vitest';
import { join, resolve } from 'node:path';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { androidSigningCertificateSha256, existingAndroidSigning, verifyAndroidSigningIdentity } from '../scripts/android-signing-policy.mjs';

// All file/credential data is synthetic in memory. No real key/token reads,
// identity generation, disk writes, SDK, subprocess or signing operation.
vi.mock('node:fs', () => ({ lstatSync: vi.fn(), readFileSync: vi.fn(), realpathSync: vi.fn() }));
const source = resolve('synthetic-source'), canonical = resolve('synthetic-private-signing');
beforeEach(() => {
  vi.mocked(lstatSync).mockReset(); vi.mocked(readFileSync).mockReset(); vi.mocked(realpathSync).mockReset();
  vi.mocked(realpathSync).mockImplementation(path => resolve(String(path)));
  vi.mocked(lstatSync).mockImplementation(path => ({ isDirectory: () => String(path) === canonical, isFile: () => String(path) !== canonical, size: 512 }) as any);
  vi.mocked(readFileSync).mockReturnValue('{"storePassword":"synthetic-fixture-not-a-real-secret"}');
});
describe('existing-only Android signing policy (simulated files, not actual signing)', () => {
  it('references canonical material without copying, generating or reading key bytes', () => {
    expect(existingAndroidSigning(source, canonical)).toEqual({ directory: canonical, credentials: join(canonical, 'signing.json'), keystore: join(canonical, 'release.keystore') });
    expect(readFileSync).toHaveBeenCalledTimes(1); expect(readFileSync).toHaveBeenCalledWith(join(canonical, 'signing.json'), 'utf8');
  });
  it('retains the original root-relative directory when no override is provided', () => {
    const expected = join(source, 'backups', 'android-signing');
    vi.mocked(lstatSync).mockImplementation(path => ({ isDirectory: () => String(path) === expected, isFile: () => String(path) !== expected, size: 512 }) as any);
    expect(existingAndroidSigning(source).directory).toBe(expected);
  });
  it.each(['', 'relative-private-key'])('rejects an ambiguous override %j', value => {
    expect(() => existingAndroidSigning(source, value)).toThrow('absolute path'); expect(readFileSync).not.toHaveBeenCalled();
  });
  it.each(['directory', 'signing.json', 'release.keystore'])('refuses missing %s without creating a replacement', missing => {
    vi.mocked(lstatSync).mockImplementation(path => {
      if (missing === 'directory' || String(path).endsWith(missing)) throw Error('missing');
      return { isDirectory: () => String(path) === canonical, isFile: () => String(path) !== canonical, size: 512 } as any;
    });
    expect(() => existingAndroidSigning(source, canonical)).toThrow('never generate a replacement');
  });
  it('refuses linked paths before reading signing metadata', () => {
    vi.mocked(realpathSync).mockReturnValue(resolve('other-private-directory'));
    expect(() => existingAndroidSigning(source, canonical)).toThrow('linked'); expect(readFileSync).not.toHaveBeenCalled();
  });
  it.each(['{}', 'null', '{"storePassword":false}', '{"storePassword":""}', 'broken synthetic-fixture-not-a-real-secret'])('rejects malformed metadata without echoing it (%#)', data => {
    vi.mocked(readFileSync).mockReturnValue(data);
    let caught: any; try { existingAndroidSigning(source, canonical); } catch (error) { caught = error; }
    expect(caught?.message).toContain('Existing Android signing material'); expect(caught?.message).not.toContain('synthetic-fixture');
  });
  it('refuses empty files and oversized metadata before reading it', () => {
    vi.mocked(lstatSync).mockImplementation(path => ({ isDirectory: () => String(path) === canonical, isFile: () => String(path) !== canonical, size: String(path).endsWith('signing.json') ? 65537 : 0 }) as any);
    expect(() => existingAndroidSigning(source, canonical)).toThrow('invalid'); expect(readFileSync).not.toHaveBeenCalled();
  });
});
describe('exact production APK certificate', () => {
  const output = (hash = androidSigningCertificateSha256) => `Verified using v2 scheme (APK Signature Scheme v2): true\nSigner #1 certificate SHA-256 digest: ${hash}\n`;
  it('accepts the known identity only with a successful integrity verification', () => {
    expect(verifyAndroidSigningIdentity(output())).toBe(androidSigningCertificateSha256);
    expect(verifyAndroidSigningIdentity(output(androidSigningCertificateSha256.toUpperCase()))).toBe(androidSigningCertificateSha256);
  });
  it('refuses different keys, absent signer data and multiple signers', () => {
    expect(() => verifyAndroidSigningIdentity(output('a'.repeat(64)))).toThrow('identity differs');
    expect(() => verifyAndroidSigningIdentity('Verified using v2 scheme: true\n')).toThrow('identity differs');
    expect(() => verifyAndroidSigningIdentity(output() + `Signer #2 certificate SHA-256 digest: ${androidSigningCertificateSha256}\n`)).toThrow('identity differs');
  });
  it('does not equate a matching certificate string with verified APK integrity', () => {
    expect(() => verifyAndroidSigningIdentity(output().replace(': true', ': false'))).toThrow('did not verify');
  });
});
