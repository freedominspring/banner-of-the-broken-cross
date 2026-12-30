// Shared release/update helpers. Copy only changed browser files and retain
// asset timestamps so NSIS SetOverwrite ifdiff can do the same on future runs.
import { cpSync, existsSync, lstatSync, readFileSync, utimesSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

export function compareVersions(a, b) {
  const parse = value => {
    if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value)) throw new Error(`Invalid release version: ${value}`);
    const parts = value.split('.').map(Number);
    if (!parts.every(Number.isSafeInteger)) throw new Error(`Invalid release version: ${value}`);
    return parts;
  };
  const aa = parse(a), bb = parse(b);
  for (let i = 0; i < 3; i++) if (aa[i] !== bb[i]) return aa[i] - bb[i];
  return 0;
}

export function browserReleaseVersion(folder) {
  const file = join(folder, 'version.json');
  if (!existsSync(file)) return null; // legacy installed browser
  const info = JSON.parse(readFileSync(file, 'utf8'));
  if (info.product !== 'Banner of the Broken Cross') throw new Error('Unexpected browser release product.');
  compareVersions(info.version, info.version);
  return info.version;
}

export function syncBrowserFiles(source, target) {
  const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
  const result = { copied: 0, unchanged: 0 };
  cpSync(source, target, { recursive: true, preserveTimestamps: true, filter: (src, dest) => {
    const st = lstatSync(src);
    if (st.isDirectory()) return true;
    if (!st.isFile()) throw new Error(`Browser payload contains a non-file: ${src}`);
    if (existsSync(dest)) {
      const existing = lstatSync(dest);
      if (!existing.isFile()) throw new Error(`Browser update target is not a regular file: ${dest}`);
      if (existing.size === st.size && hash(src) === hash(dest)) {
        // Normalize legacy installation dates without rewriting unchanged data.
        utimesSync(dest, st.atime, st.mtime);
        result.unchanged++; return false;
      }
    }
    result.copied++; return true;
  } });
  return result;
}
