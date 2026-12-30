import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSync } from 'rolldown/utils';
import { createServer } from 'vite';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CATALOG_PATH = 'assets/audio/voices/catalog.json';
const sha256 = text => createHash('sha256').update(text).digest('hex');
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const own = (node, name) => node?.type === 'ObjectExpression' ? node.properties.find(p => p.type === 'Property' && (p.key.name ?? p.key.value) === name)?.value : undefined;
const literal = node => node?.type === 'Literal' ? node.value : undefined;

function visit(node, fn, ancestors = []) {
  if (!node || typeof node !== 'object') return;
  if (typeof node.type === 'string') fn(node, ancestors);
  for (const [key, value] of Object.entries(node)) {
    if (key === 'parent') continue;
    if (Array.isArray(value)) for (const child of value) visit(child, fn, [...ancestors, node]);
    else if (value && typeof value === 'object') visit(value, fn, [...ancestors, node]);
  }
}

/** Parse actual source declarations for provenance, not a regex transcription. */
function sourceInventory(root) {
  const cache = new Map();
  function source(file) {
    if (cache.has(file)) return cache.get(file);
    const absolute = path.resolve(root, file);
    assert(absolute.startsWith(path.resolve(root) + path.sep), `Source escapes repository: ${file}`);
    const text = readFileSync(absolute, 'utf8'), json = file.endsWith('.json');
    const parsed = parseSync(json ? file + '.js' : file, json ? '(' + text + ')' : text);
    assert.equal(parsed.errors.length, 0, `${file}: ${JSON.stringify(parsed.errors)}`);
    const entry = { file, text, ast: parsed.program, offset: json ? -1 : 0, sha256: sha256(text), literals: [] };
    visit(entry.ast, (node, ancestors) => {
      if (node.type !== 'Literal' || typeof node.value !== 'string') return;
      const objects = ancestors.filter(a => a.type === 'ObjectExpression');
      const ids = objects.map(a => literal(own(a, 'id'))).filter(v => typeof v === 'string');
      for (const call of ancestors.filter(a => a.type === 'CallExpression')) {
        if (typeof literal(call.arguments[0]) === 'string') ids.push(literal(call.arguments[0]));
      }
      const speakers = objects.map(a => literal(own(a, 'speaker'))).filter(v => typeof v === 'string');
      entry.literals.push({ node, ids, speakers });
    });
    cache.set(file, entry); return entry;
  }
  function position(entry, node) {
    const start = node.start + entry.offset, before = entry.text.slice(0, start), last = before.lastIndexOf('\n');
    return { file: entry.file, line: before.split('\n').length, column: start - last, startUTF16: start, endUTF16: node.end + entry.offset };
  }
  function locate(file, text, { id, scene, speaker } = {}) {
    const entry = source(file);
    const matches = entry.literals.filter(n => n.node.value === text).map(n => ({ ...n,
      score: (id && n.ids.includes(id) ? 100 : 0) + (scene && n.ids.includes(scene) ? 50 : 0) + (speaker && n.speakers.includes(speaker) ? 10 : 0) }));
    assert(matches.length, `No literal source for ${file}: ${JSON.stringify(text)}`);
    const best = Math.max(...matches.map(n => n.score)), winners = matches.filter(n => n.score === best);
    assert.equal(winners.length, 1, `Ambiguous source for ${file} ${id ?? scene ?? ''}: ${JSON.stringify(text)}`);
    return position(entry, winners[0].node);
  }
  function paragraph(file, paragraph, text) {
    const entry = source(file); let found;
    visit(entry.ast, node => {
      if (node.type === 'ObjectExpression' && literal(own(node, 'p')) === paragraph) {
        assert(!found, `Duplicate paragraph ${paragraph} in ${file}`); found = own(node, 'text');
      }
    });
    assert.equal(literal(found), text, `${file}: paragraph ${paragraph} changed while cataloguing`);
    return position(entry, found);
  }
  function stages(file, name) {
    const entry = source(file); let array;
    visit(entry.ast, node => { if (node.type === 'VariableDeclarator' && node.id.name === name) array = node.init; });
    assert.equal(array?.type, 'ArrayExpression', `${file}: ${name} must remain an explicit stage array`);
    return array.elements.map((node, index) => {
      const text = own(node, 'text'), phase = literal(own(node, 'phase'));
      assert.equal(typeof literal(text), 'string'); assert.equal(typeof phase, 'string');
      return { phase, index, text: literal(text), source: position(entry, text) };
    });
  }
  return { source, locate, paragraph, stages,
    hashes: () => Object.fromEntries([...cache.values()].sort((a, b) => compare(a.file, b.file)).map(s => [s.file, s.sha256])) };
}

const INTRO_IDS = {
  'frame_01_storm.png': 'shoreless-storm', 'frame_02_library.png': 'library-weather',
  'frame_03_paper_birds.png': 'paper-birds', 'frame_04_burned_wing.png': 'burned-wing',
  'frame_05_bronze_doors.png': 'bronze-doors', 'frame_06_horde.png': 'horde',
  'frame_07_heroes.png': 'christian', 'frame_08_title.png': 'natalie',
};
// Persistent authored identities for the only ID-less expansion inserts. A
// changed line requires an explicit reviewed mapping, not a shifted index.
const ONTARIO_INSERTS = [
  ['Dominion guard', 'You were ordered to release it.', 'guard-release-order'],
  ['Christian', 'It would have broken.', 'christian-brace-explanation'],
  ['Dominion guard', 'The stone?', 'guard-the-stone'],
];

/** Catalogues live route exports, including all unselected branches. This only
 * imports pure data modules through Vite SSR; it never starts a game or audio. */
export async function buildVoiceCatalog({ root = ROOT } = {}) {
  const inventory = sourceInventory(root), temp = await mkdtemp(path.join(os.tmpdir(), 'bbc-voice-catalog-'));
  let server;
  try {
    server = await createServer({ root, configFile: false, publicDir: false, cacheDir: path.join(temp, 'vite-cache'), logLevel: 'error',
      server: { watch: null, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } });
    const load = file => server.ssrLoadModule('/' + file);
    const api = await load('src/game/voice-catalog.ts');
    const one = await load('src/game/campaign-story.ts');
    const two = await load('src/game/mission-two-story.ts');
    const three = await load('src/game/mission-three-story.ts');
    const { normalizeWriting } = await load('src/game/writing.ts');
    const occurrences = [], emptyParagraphs = [], keys = new Map(), byId = new Set();
    function add({ id, speaker, text, ...context }) {
      if (!text.trim()) return;
      assert(!byId.has(id), `Duplicate occurrence ID ${id}`); byId.add(id);
      const actor = api.canonicalSpeaker(speaker), key = api.voiceTextKey(speaker, text);
      const occurrence = { id, speaker, ...context };
      const prior = keys.get(key);
      assert(!prior || prior.text === text && prior.actor === actor, `Voice lookup collision: ${key}`);
      if (prior) prior.occurrences.push(occurrence);
      else keys.set(key, { id: key, key, speaker, actor, text, synthesisText: api.voiceSynthesisText(text),
        ...(api.voiceSynthesisText(text) !== text ? { pronunciationOverlay: { ...api.LOTHEN_PRONUNCIATION, matches: [...text.matchAll(/\bLothen\b/gi)].length } } : {}),
        textSha256: sha256(text), occurrences: [occurrence] });
      occurrences.push({ key, actor, text, ...occurrence });
    }
    const chapterSlices = new Map();
    function indexChapter(source, beats, chapter) {
      const file = `src/game/data/chapter-${chapter === 2 ? 'two' : 'three'}-source.ts`;
      for (const paragraph of source) {
        const parts = beats(paragraph.p, paragraph.p), location = inventory.paragraph(file, paragraph.p, paragraph.text);
        let cursor = 0;
        for (const part of parts) {
          const start = paragraph.text.indexOf(part.text, cursor);
          assert(start >= cursor, `Missing exact source slice ${part.id}`);
          const end = start + part.text.length; cursor = end;
          const source = { ...location, book: 1, chapter, paragraph: paragraph.p, part: part.source.part,
            sliceStartUTF16: start, sliceEndUTF16: end, paragraphTextSha256: sha256(paragraph.text) };
          chapterSlices.set(`${chapter}:${part.id}`, source);
          if (!part.text.trim()) emptyParagraphs.push({ id: `book1:chapter${chapter}:p${paragraph.p}:part${part.source.part}`, source });
        }
      }
    }
    const chapterTwo = await load('src/game/data/chapter-two-source.ts');
    const chapterThree = await load('src/game/data/chapter-three-source.ts');
    indexChapter(chapterTwo.CHAPTER_TWO_SOURCE, two.chapterTwoBeats, 2);
    indexChapter(chapterThree.CHAPTER_THREE_SOURCE, three.chapterThreeBeats, 3);
    const routes = [[1, one.CAMPAIGN_ROUTE], [2, two.MISSION_TWO_ROUTE], [3, three.MISSION_THREE_ROUTE]];
    for (const [mission, scenes] of routes) for (const scene of scenes) {
      const walk = (beats, branch = []) => {
        for (const beat of beats) {
          let beatId = beat.id;
          if (!beatId) {
            assert.equal(mission, 1, `New ID-less beat in mission ${mission}: ${beat.text}`);
            assert.equal(scene.id, 'chapter-one-ontario', `New ID-less beat in ${scene.id}: ${beat.text}`);
            beatId = ONTARIO_INSERTS.find(([speaker, text]) => speaker === beat.speaker && text === beat.text)?.[2];
            assert(beatId, `ID-less Ontario dialogue needs an explicit stable mapping: ${beat.text}`);
          }
          let source;
          if (beat.source) {
            source = chapterSlices.get(`${beat.source.chapter}:${beat.id}`);
            assert(source, `Missing paragraph provenance for ${beat.id}`);
          } else {
            const file = mission === 1 ? (beat.id?.startsWith('original-') ? 'src/game/campaign-story.ts' : 'src/game/campaign-expansion.ts')
              : `src/game/mission-${mission === 2 ? 'two' : 'three'}-story.ts`;
            source = inventory.locate(file, beat.text, { id: beat.id, scene: scene.id, speaker: beat.speaker });
          }
          const branchId = branch.length ? ':branch:' + branch.map(b => `${b.choice}/${b.option}`).join('/') : '';
          const id = `campaign:m${mission}:${scene.id}${branchId}:${beatId}`;
          add({ id, route: `campaign-${mission}`, mission, scene: scene.id, beat: beatId, branch, speaker: beat.speaker, text: beat.text, source,
            ...(beat.vision ? { presentation: 'replaced-by-vision-stages', vision: beat.vision } : {}) });
          for (const option of beat.choice?.options ?? []) walk(option.beats, [...branch, { choice: beatId, option: option.id }]);
          if (beat.vision) {
            const stages = inventory.stages('src/game/campaign-vision.ts', beat.vision === 'teacher' ? 'TEACHER' : 'NATALIE');
            for (const stage of stages) add({ id: `${id}:vision:${beat.vision}:${stage.phase}:${stage.index}`, route: 'vision', mission, scene: scene.id,
              beat: beatId, branch, vision: beat.vision, phase: stage.phase, stage: stage.index, parent: id,
              speaker: 'Narrator', text: stage.text, source: stage.source });
          }
        }
      };
      walk(scene.beats);
    }
    const barkFile = 'content/writing/barks.json', rawBarks = JSON.parse(inventory.source(barkFile).text);
    const barks = normalizeWriting(rawBarks, 'barks');
    assert.deepEqual(barks.warnings, [], 'Malformed/duplicate barks cannot be silently omitted from voice coverage');
    // Original speaker labels are retained in provenance while normalized labels
    // match BarkDirector at runtime. Exact subtitle text is never normalized.
    for (const bark of barks.lines) add({ id: `horde:${bark.id}`, route: 'horde-bark', bark: bark.id, trigger: bark.trigger,
      speaker: bark.speaker ?? 'Narrator', text: bark.text, source: inventory.locate(barkFile, bark.text, { id: bark.id }) });
    const introFile = 'assets/cinematics/intro/intro.json', slides = JSON.parse(inventory.source(introFile).text);
    slides.forEach((slide, index) => {
      if (!slide.subtitle?.text?.trim()) return;
      const slideId = INTRO_IDS[slide.image]; assert(slideId, `Assign a stable intro identity for ${slide.image}`);
      add({ id: `intro:${slideId}`, route: 'intro', slide: slideId, slideIndex: index, image: slide.image,
        speaker: slide.subtitle.speaker || 'Narrator', text: slide.subtitle.text,
        source: inventory.locate(introFile, slide.subtitle.text) });
    });
    for (const bark of api.ENEMY_VOICE_BARKS) add({ id: `enemy:${bark.id}`, route: 'enemy-bark', bark: bark.id,
      trigger: bark.trigger, speaker: bark.speaker, text: bark.text, source: inventory.locate('src/game/voice-catalog.ts', bark.text, { id: bark.id }) });
    // Include relevant pure-module dependency hashes, without build/version or
    // absolute-machine paths making the catalog nondeterministic.
    for (const file of ['src/game/campaign-story.ts', 'src/game/campaign-expansion.ts', 'src/game/mission-two-story.ts',
      'src/game/mission-three-story.ts', 'src/game/writing.ts', 'src/game/voice-catalog.ts']) inventory.source(file);
    const lines = [...keys.values()].sort((a, b) => compare(a.key, b.key));
    for (const line of lines) line.occurrences.sort((a, b) => compare(a.id, b.id));
    const actors = [...new Set(lines.map(l => l.actor))].sort(compare).map(id => ({ id,
      speakers: [...new Set(lines.filter(l => l.actor === id).flatMap(l => l.occurrences.map(o => o.speaker)))].sort(compare),
      lines: lines.filter(l => l.actor === id).length, occurrences: occurrences.filter(o => o.actor === id).length }));
    const routeCounts = Object.fromEntries([...new Set(occurrences.map(o => o.route))].sort(compare).map(route => [route, occurrences.filter(o => o.route === route).length]));
    return { version: 1, keyVersion: 1, status: 'text-only-no-audio',
      description: 'Exact runtime dialogue inventory; contains no recordings, generated-take assertions or audio manifest entries.',
      identityPolicy: 'Occurrence IDs namespace mission/scene/branch/authored beat. Existing original-N source-beat anchors and explicit Ontario/intro identities are retained. Text keys include conservative canonical role plus exact UTF-16 subtitle text; SHA-256 separately binds its UTF-8 bytes.',
      sourceLocationPolicy: '1-based line/column and zero-based UTF-16 file offsets identify the declared string literal. Chapter slices additionally identify zero-based UTF-16 offsets within the decoded original paragraph.',
      synthesisPolicy: 'Fixed author-approved overlay author-approved-lothen-loathe-en replaces /\\bLothen\\b/gi with loathe-en for synthesis only, retaining possessives. Each affected entry records pronunciationOverlay. All other characters, subtitle text, identity keys and text SHA-256 remain unchanged.',
      summary: { occurrences: occurrences.length, lines: lines.length, distinctExactTexts: new Set(lines.map(l => l.text)).size,
        actors: actors.length, routes: routeCounts, campaignScenes: routes.reduce((total, [, scenes]) => total + scenes.length, 0),
        branchOccurrences: occurrences.filter(o => o.branch?.length).length,
        visionParentCaptions: occurrences.filter(o => o.presentation === 'replaced-by-vision-stages').length,
        emptySourceParts: emptyParagraphs.length }, actors, sources: inventory.hashes(), emptySourceParts: emptyParagraphs, lines };
  } finally {
    try { await server?.close(); } finally {
      assert(path.resolve(temp).startsWith(path.resolve(os.tmpdir()) + path.sep + 'bbc-voice-catalog-'));
      await rm(temp, { recursive: true, force: true });
    }
  }
}

export function serializeVoiceCatalog(catalog) { return JSON.stringify(catalog, null, 2) + '\n'; }

async function main() {
  const args = process.argv.slice(2); assert(args.every(a => ['--check', '--write'].includes(a)), 'Use --write or --check');
  assert(!(args.includes('--check') && args.includes('--write')), '--check and --write are mutually exclusive');
  const catalog = await buildVoiceCatalog(), serialized = serializeVoiceCatalog(catalog), target = path.join(ROOT, CATALOG_PATH);
  if (args.includes('--check')) {
    assert(existsSync(target), 'Voice catalog missing; run node scripts/voice-catalog.mjs --write');
    assert.equal(await readFile(target, 'utf8'), serialized, 'Voice catalog stale; regenerate and review exact dialogue/cast changes');
  } else if (args.includes('--write')) {
    await mkdir(path.dirname(target), { recursive: true }); await writeFile(target, serialized);
  }
  console.log(JSON.stringify({ path: CATALOG_PATH, written: args.includes('--write'), checked: args.includes('--check'), ...catalog.summary }, null, 2));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(error => { console.error(error); process.exitCode = 1; });
