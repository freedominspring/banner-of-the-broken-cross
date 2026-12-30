// Silent VO placeholders (doc §20): one clip per writing line id at assets/audio/vo/<id>.ogg, length
// 0.4 s + 0.06 s/char (same as voDuration in src/game/barks.ts). Idempotent: existing clips with the right
// length are kept; clips for retired ids are removed. Writes assets/audio/vo/index.json (id → duration, source).
// Generated in-house (license OWN). Usage: node scripts/vo-placeholders.mjs
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const dir = 'assets/audio/vo'; fs.mkdirSync(dir, { recursive: true });
const arr = j => Array.isArray(j) ? j : Object.values(j).find(Array.isArray) ?? [];
const lines = [];
for (const f of ['barks', 'codex', 'loading']) for (const l of arr(JSON.parse(fs.readFileSync(`content/writing/${f}.json`, 'utf8')))) if (l && typeof l.id === 'string' && typeof l.text === 'string') lines.push({ id: l.id, file: f, text: l.text });
const prev = fs.existsSync(`${dir}/index.json`) ? JSON.parse(fs.readFileSync(`${dir}/index.json`, 'utf8')).clips ?? {} : {};
const clips = {}; let made = 0, kept = 0;
for (const l of lines) {
  const dur = +(0.4 + 0.06 * l.text.length).toFixed(2); const out = path.join(dir, `${l.id}.ogg`);
  if (fs.existsSync(out) && prev[l.id]?.dur === dur) kept++;
  else { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', String(dur), '-c:a', 'libvorbis', '-q:a', '0', out]); made++; }
  clips[l.id] = { dur, source: l.file, license: 'OWN', placeholder: true };
}
let removed = 0; for (const f of fs.readdirSync(dir)) if (f.endsWith('.ogg') && !clips[f.slice(0, -4)]) { fs.unlinkSync(path.join(dir, f)); removed++; }
fs.writeFileSync(`${dir}/index.json`, JSON.stringify({ version: 1, generator: 'scripts/vo-placeholders.mjs', note: 'silent placeholders, replace with recorded VO under the same ids', clips }, null, 1));
console.log(`vo: ${lines.length} lines, ${made} generated, ${kept} kept, ${removed} retired removed`);
