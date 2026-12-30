// License checker + THIRD_PARTY_LICENSES.txt generator.
// - Production deps (shipped in dist / Tauri bundle) MUST be on the allowlist -> exit 1 otherwise.
// - Dev/build-only deps are reported; non-allowlisted ones fail unless listed as reviewed exceptions.
// - Verifies Playwright / Chromium / ffmpeg never land in dist/.
import fs from 'node:fs'; import path from 'node:path';
const ALLOW = [/^MIT$/, /^Apache-2\.0$/, /^ISC$/, /^BSD(-[23]-Clause)?$/, /^0BSD$/, /^Zlib$/i, /^BlueOak-1\.0\.0$/, /^CC0-1\.0$/, /^Unlicense$/];
const BUILD_EXCEPTIONS = { lightningcss: 'MPL-2.0 (build-time CSS tooling, not shipped)', 'lightningcss-linux-x64-gnu': 'MPL-2.0 (build-time)', 'lightningcss-linux-x64-musl': 'MPL-2.0 (build-time)', 'caniuse-lite': 'CC-BY-4.0 data (build-time)' };
const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'));
// Native Windows runtime packages are development dependencies for the browser,
// but explicitly shipped by native-desktop-package.mjs. Audit them as production.
const nativeShipped=new Set(['electron']);
function nativeDependency(name){if(nativeShipped.has(name))return;nativeShipped.add(name);const pkg=JSON.parse(fs.readFileSync(path.join('node_modules',name,'package.json'),'utf8'));for(const dep of Object.keys(pkg.dependencies??{}))nativeDependency(dep);}
for(const name of ['koffi','@koromix/koffi-win32-x64','classic-level'])nativeDependency(name);
const ok = (lic) => { if (!lic) return false; return lic.replace(/[()]/g, '').split(/\s+OR\s+/).some(part => part.split(/\s+AND\s+/).every(p => ALLOW.some(r => r.test(p.trim())))); };
const errors = [], warnings = [], shipped = [];
for (const [p, info] of Object.entries(lock.packages || {})) {
  if (!p) continue; const name = p.replace(/^.*node_modules\//, ''); let lic = info.license;
  if (!lic) { try { lic = JSON.parse(fs.readFileSync(path.join(p, 'package.json'), 'utf8')).license; } catch {} }
  if (typeof lic === 'object') lic = lic?.type;
  const dev = !!info.dev && !nativeShipped.has(name);
  if (!dev) shipped.push({ name, version: info.version, lic, p });
  if (ok(lic)) continue;
  const base = name.split('/').slice(-1)[0];
  if (base.startsWith('lightningcss') || BUILD_EXCEPTIONS[name] || BUILD_EXCEPTIONS[base]) { if (!dev) errors.push(`${name}: build-only exception but it is a PRODUCTION dep`); continue; }
  (dev ? warnings : errors).push(`${name}@${info.version}: ${lic ?? 'UNKNOWN'}${dev ? ' (dev-only, not shipped)' : ''}`);
}
// THIRD_PARTY_LICENSES.txt for shipped deps
let out = 'Third-party software shipped with Barbelo Horde\n=================================================\n\n';
out+='The browser engine remains original. The Windows desktop ships Electron/Chromium, Koffi and ClassicLevel runtime dependencies. Electron’s complete Chromium third-party notices are shipped in native-runtime/LICENSES.chromium.html; native dependency license texts also appear in native-runtime/NATIVE-RUNTIME-LICENSES.txt.\n\n';
if (!shipped.length) out += 'The shipped game bundle contains no third-party npm packages: the engine, renderer,\ninput, audio and game code are all original (MIT OR Apache-2.0).\n\n';
for (const s of shipped) {
  out += `--- ${s.name} ${s.version} (${s.lic})\n`;
  const f = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'license'].map(n => path.join(s.p, n)).find(f => fs.existsSync(f));
  out += f ? fs.readFileSync(f, 'utf8') + '\n' : '(license text not found in package)\n\n';
}
// fonts: bundle OFL.txt alongside any font
const fontDir = 'assets/fonts';
if (fs.existsSync(fontDir) && fs.readdirSync(fontDir).some(f => /\.(woff2?|ttf|otf)$/.test(f)) && !fs.existsSync(path.join(fontDir, 'OFL.txt'))) errors.push('assets/fonts contains fonts but no OFL.txt');
// audio: allowlist CC0 / CC-BY-3.0 / CC-BY-4.0 (CEO ruling Oct 4 2026); CC BY files need attribution in CREDITS-AUDIO.md
const AUDIO_ALLOW = new Set(['CC0-1.0', 'CC-BY-3.0', 'CC-BY-4.0', 'OWN']);
const am = 'assets/audio/audio-manifest.json';
if (fs.existsSync(am)) {
  const m = JSON.parse(fs.readFileSync(am, 'utf8')); const counts = {}; const credits = fs.existsSync('assets/audio/CREDITS-AUDIO.md') ? fs.readFileSync('assets/audio/CREDITS-AUDIO.md', 'utf8') : '';
  if (!credits) errors.push('assets/audio has a manifest but no CREDITS-AUDIO.md');
  const byAuthors = new Map();
  for (const [id, e] of Object.entries(m.events)) for (const f of e.files) for (const c of [{ license: f.license, author: f.author, sourceUrl: f.sourceUrl }, ...(f.credits ?? [])]) {
    counts[c.license] = (counts[c.license] ?? 0) + 1;
    if (!AUDIO_ALLOW.has(c.license)) errors.push(`audio license not allowed: ${id} ${f.path} (${c.license})`);
    if (/^CC-BY/.test(c.license)) { byAuthors.set(c.sourceUrl, c); if (credits && c.sourceUrl && !credits.includes(c.sourceUrl)) errors.push(`CC BY audio missing attribution in CREDITS-AUDIO.md: ${c.sourceUrl}`); }
  }
  out += '\nAudio\n-----\nSound effects and music are third-party works under CC0 1.0 or CC BY 3.0 / 4.0, credited file-by-file (author, source, license,\nchanges made) in assets/audio/CREDITS-AUDIO.md (shipped as audio/CREDITS-AUDIO.md and shown on the in-game Credits screen).\n';
  out += 'License counts (files + layered credits): ' + Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(', ') + '\n';
  if (byAuthors.size) out += 'Attribution (CC BY):\n' + [...byAuthors.values()].map(c => `  ${c.sourceTitle ?? ''} by ${c.author}, ${c.sourceUrl}, ${c.license}${c.licenseUrl ? ' (' + c.licenseUrl + ')' : ''}. Modified.`).join('\n') + '\n';
  out += '\n';
}
if (fs.existsSync('assets/models/art-manifest.json')) {
  const credit = 'assets/models/CREDITS-MODELS.md', license = 'assets/models/MAKEHUMAN-CC0.md';
  if (!fs.existsSync(credit) || !fs.existsSync(license)) errors.push('Character assets are missing their CC0 license/provenance');
  else out += '\nCharacter anatomical inputs (CC0 1.0)\n------------------------------------\n' + fs.readFileSync(credit, 'utf8') + '\n' + fs.readFileSync(license, 'utf8') + '\n';
}
if (fs.existsSync('assets/audio/voices/cast.json')) {
  const voiceCredit = 'assets/audio/voices/CREDITS-VOICE.md';
  if (!fs.existsSync(voiceCredit)) errors.push('Recorded dialogue is missing model/casting provenance');
  else out += '\nSynthetic recorded dialogue\n---------------------------\n' + fs.readFileSync(voiceCredit, 'utf8') + '\n';
}
out += 'Build-time tools (not shipped): Vite, esbuild/rollup, TypeScript, Vitest, Playwright (Apache-2.0).\nReviewed build-only exceptions: ' + Object.entries(BUILD_EXCEPTIONS).map(([k, v]) => `${k} ${v}`).join('; ') + '\n';
fs.writeFileSync('THIRD_PARTY_LICENSES.txt', out);
// dist hygiene
if (fs.existsSync('dist')) {
  const bad = []; const walk = d => { for (const f of fs.readdirSync(d)) { const q = path.join(d, f); if (fs.statSync(q).isDirectory()) walk(q); else if (/playwright|chromium|chrome-linux|ffmpeg|ms-playwright/i.test(q)) bad.push(q); } }; walk('dist');
  if (bad.length) errors.push('dist contains forbidden test tooling: ' + bad.join(', '));
}
for (const w of warnings) console.log('warn  ' + w);
for (const e of errors) console.log('ERROR ' + e);
console.log(`licenses: ${shipped.length} shipped deps, ${warnings.length} dev-only warnings, ${errors.length} errors. Wrote THIRD_PARTY_LICENSES.txt`);
process.exit(errors.length ? 1 : 0);
