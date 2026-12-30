// Public signing identity and read-only access policy. Never generate keys here.
import { isAbsolute, join, resolve } from 'node:path';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';

import releaseIdentity from '../android/release-identity.json' with { type: 'json' };
export const androidPackageId = releaseIdentity.packageId;
export const androidActivityClass = releaseIdentity.activityClass;
export const androidSigningCertificateSha256 = releaseIdentity.certificateSha256;
const samePath = (a, b) => process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;

/** A temporary D build may reference the existing canonical private directory.
 * No copies, generated passwords, replacement keys or changed identity. */
export function existingAndroidSigning(root, override) {
  if (override !== undefined && (typeof override !== 'string' || !override.trim() || !isAbsolute(override))) throw Error('Android signing directory must be an explicit absolute path.');
  const directory = resolve(override ?? join(root, 'backups', 'android-signing'));
  const credentials = join(directory, 'signing.json'), keystore = join(directory, 'release.keystore');
  try {
    const dir = lstatSync(directory), meta = lstatSync(credentials), key = lstatSync(keystore);
    if (!dir.isDirectory() || !meta.isFile() || !key.isFile() || meta.size <= 0 || meta.size > 65536 || key.size <= 0
      || !samePath(realpathSync(directory), directory) || !samePath(realpathSync(credentials), credentials) || !samePath(realpathSync(keystore), keystore)) throw Error();
    const data = JSON.parse(readFileSync(credentials, 'utf8'));
    if (typeof data?.storePassword !== 'string' || !data.storePassword.length) throw Error();
  } catch {
    // Never echo parser excerpts, private data or the underlying error.
    throw Error('Existing Android signing material is missing, invalid or linked. Restore the original private key/metadata; never generate a replacement for this update.');
  }
  return { directory, credentials, keystore };
}

/** A valid signature from a different key is not a valid production update. */
export function verifyAndroidSigningIdentity(output) {
  if (!/Verified using v[23] scheme.*true/i.test(output)) throw Error('APK v2/v3 signature did not verify.');
  const certificates = [...output.matchAll(/^Signer #(\d+) certificate SHA-256 digest:\s*([a-f0-9:]+)\s*$/gmi)];
  const actual = certificates[0]?.[2].replaceAll(':', '').toLowerCase();
  if (certificates.length !== 1 || certificates[0][1] !== '1' || actual !== androidSigningCertificateSha256) throw Error('APK signing identity differs from the existing production certificate; candidate refused.');
  return actual;
}
