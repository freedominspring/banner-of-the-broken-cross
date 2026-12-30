/** Publish only complete, hash-bound reviewed recordings; never manufacture
 * missing takes or listening approvals. Raw work/models remain on D:. */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, realpath, stat, mkdir, copyFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildVoiceCatalog, serializeVoiceCatalog, ROOT } from './voice-catalog.mjs';
import { validateVoiceMetadata, inspectVoiceClip, validateVoiceAssets } from './voice-assets-check.mjs';

const sha = value => createHash('sha256').update(value).digest('hex');
const json = async file => JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, ''));

export function assembleVoiceManifest(catalog, cast, takes, reviews, hashes, listeningReviews = null) {
  assert.equal(takes.revision, cast.revision, 'Take model revision differs');
  assert.equal(takes.seedApplied, false, 'Unexpected deterministic-seed claim');
  assert.equal(reviews.reviewPolicy, 'automated-transcript-and-signal', 'Unreviewed QA policy');
  const approvals = listeningReviews?.entries ?? {};
  if (listeningReviews !== null) {
    assert.equal(listeningReviews.version, 1, 'Unknown listening receipt version');
    assert(listeningReviews.entries && typeof listeningReviews.entries === 'object' && !Array.isArray(listeningReviews.entries), 'Invalid listening entries');
    const keys = new Set(catalog.lines.map(line => line.key));
    for (const key of Object.keys(approvals)) assert(keys.has(key), `Unknown listening approval key: ${key}`);
  }
  const manifest = { version: 1, ...hashes, engine: cast.engine, model: cast.model, revision: cast.revision,
    license: cast.license, seedApplied: false, reviewPolicy: Object.keys(approvals).length ? 'mixed-reviewed' : reviews.reviewPolicy, asrPolicy: reviews.asrPolicy,
    references: {}, lines: {} };
  for (const { id } of catalog.actors) {
    const reference = takes.references[id], qa = reviews.entries[`reference:${id}`];
    assert(reference && qa, `Missing actor reference/review: ${id}`);
    assert.equal(reference.text, cast.referenceText, `${id}: reference transcript changed`);
    assert.equal(reference.direction, cast.actors[id].direction, `${id}: actor direction changed`);
    assert.equal(qa.rawSha256, reference.sha256, `${id}: review belongs to a different reference`);
    assert.equal(qa.audioSha256, reference.sha256, `${id}: reference review hash differs`);
    manifest.references[id] = { referenceId: reference.referenceId, sha256: reference.sha256,
      textSha256: sha(reference.text), directionSha256: sha(reference.direction),
      noRealPersonReference: reference.noRealPersonReference, noOmniVoiceReference: reference.noOmniVoiceReference,
      reviewPolicy: reviews.reviewPolicy, review: qa.review,
      audition: { status: 'not-listened', audioSha256: reference.sha256, actingReview: 'not-verified', accentReview: 'not-verified' } };
  }
  for (const line of catalog.lines) {
    const take = takes.lines[line.key], qa = reviews.entries[line.key];
    assert(take && qa, `Missing take/review: ${line.key}`);
    for (const field of ['actor', 'text', 'synthesisText', 'textSha256']) assert.equal(take[field], line[field], `${line.key}: stale ${field}`);
    assert.equal(take.referenceSha256, manifest.references[line.actor].sha256, `${line.key}: wrong actor reference`);
    assert.equal(qa.rawSha256, take.sha256, `${line.key}: review belongs to another take`);
    const approval = approvals[line.key];
    if (approval) {
      assert.equal(approval.rawSha256, take.sha256, `${line.key}: listening approval belongs to another take`);
      assert.equal(approval.referenceSha256, take.referenceSha256, `${line.key}: listening approval belongs to another reference`);
      assert.equal(approval.audioSha256, qa.audioSha256, `${line.key}: listening approval belongs to another compressed file`);
      assert.deepEqual(approval.review?.automatedReview, qa.review, `${line.key}: original automated review must be preserved exactly`);
    }
    manifest.lines[line.key] = { path: `clips/${line.key}.ogg`, speaker: line.speaker, actor: line.actor,
      text: line.text, synthesisText: line.synthesisText, textSha256: line.textSha256,
      referenceId: manifest.references[line.actor].referenceId, referenceSha256: take.referenceSha256,
      takeId: `${line.key}-${take.sha256.slice(0, 16)}`, rawSha256: take.sha256, generatedAt: take.generatedAt,
      duration: qa.review?.signal?.duration, sampleRate: 48000, channels: 1, codec: 'vorbis',
      sha256: qa.audioSha256, reviewPolicy: approval ? 'listening-reviewed' : reviews.reviewPolicy,
      review: approval ? approval.review : qa.review };
  }
  validateVoiceMetadata(catalog, cast, manifest, hashes);
  return manifest;
}

async function requireOwnedFile(root, candidate, expectedHash) {
  const resolved = await realpath(candidate);
  assert(resolved.startsWith(root + path.sep), 'Production audio must stay under the isolated voice directory');
  assert((await stat(resolved)).isFile(), 'Expected production audio file');
  assert.equal(sha(await readFile(resolved)), expectedHash, `Audio changed: ${path.basename(candidate)}`);
  return resolved;
}

async function main() {
  const args = process.argv.slice(2), options = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--write') { options.write = true; continue; }
    assert(['--root', '--ffmpeg', '--ffprobe'].includes(args[i]) && args[i + 1], 'Use --root PATH --ffmpeg PATH --ffprobe PATH [--write]');
    options[args[i].slice(2)] = args[++i];
  }
  const production = await realpath(options.root ?? 'D:/BBC-VoiceStudio');
  const voiceRoot = path.join(ROOT, 'assets/audio/voices');
  const [catalogBytes, castBytes, takes, reviews, listeningReviews] = await Promise.all([
    readFile(path.join(voiceRoot, 'catalog.json')), readFile(path.join(voiceRoot, 'cast.json')),
    json(path.join(production, 'takes.json')), json(path.join(production, 'reviews.json')),
    json(path.join(production, 'listening-reviews.json')).catch(error => { if (error.code === 'ENOENT') return null; throw error; }),
  ]);
  const catalog = JSON.parse(catalogBytes), cast = JSON.parse(castBytes);
  assert.equal(catalogBytes.toString('utf8'), serializeVoiceCatalog(await buildVoiceCatalog()), 'Stale source dialogue catalog');
  const manifest = assembleVoiceManifest(catalog, cast, takes, reviews,
    { catalogSha256: sha(catalogBytes), castSha256: sha(castBytes) }, listeningReviews);
  const mediaTools = { ffmpeg: options.ffmpeg ?? process.env.BBC_VOICE_FFMPEG ?? 'ffmpeg',
    ffprobe: options.ffprobe ?? process.env.BBC_VOICE_FFPROBE ?? 'ffprobe' };
  const verified = [];
  // Verify every input before changing any game asset.
  for (const [actor, reference] of Object.entries(manifest.references))
    await requireOwnedFile(production, takes.references[actor].path, reference.sha256);
  for (const [key, clip] of Object.entries(manifest.lines)) {
    await requireOwnedFile(production, takes.lines[key].path, clip.rawSha256);
    const source = await requireOwnedFile(production, reviews.entries[key].audioPath, clip.sha256);
    const media = await inspectVoiceClip(source, mediaTools);
    assert.equal(media.codec, clip.codec); assert.equal(media.channels, 1); assert.equal(media.sampleRate, 48000);
    assert(Math.abs(media.duration - clip.duration) <= 0.08, `${key}: actual encoded duration changed`);
    verified.push({ source, target: path.join(voiceRoot, clip.path), sha256: clip.sha256 });
  }
  if (!options.write) {
    console.log(JSON.stringify({ verified: verified.length, written: false, reviewPolicy: manifest.reviewPolicy })); return;
  }
  const clips = path.join(voiceRoot, 'clips');
  await mkdir(clips, { recursive: true });
  assert.equal(await realpath(clips), path.join(await realpath(voiceRoot), 'clips'), 'Clip directory must not be redirected');
  for (const file of verified) {
    const pending = path.join(clips, `${randomUUID()}.pending`);
    await copyFile(file.source, pending);
    assert.equal(sha(await readFile(pending)), file.sha256, 'Voice asset copy verification failed');
    await rename(pending, file.target);
  }
  const manifestPending = path.join(voiceRoot, `${randomUUID()}.pending`);
  await writeFile(manifestPending, JSON.stringify(manifest, null, 2) + '\n');
  await rename(manifestPending, path.join(voiceRoot, 'manifest.json'));
  console.log(JSON.stringify(await validateVoiceAssets(mediaTools), null, 2));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(error => {
  console.error(error.message); process.exitCode = 1;
});
