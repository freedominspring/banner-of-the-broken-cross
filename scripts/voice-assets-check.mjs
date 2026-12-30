/** Fail-closed release validation. Complete automated ASR + signal QA is a
 * valid release path; it is never labelled human listening/acting validation.
 * A text catalog alone is not voice acting. No generation/publication occurs. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildVoiceCatalog, serializeVoiceCatalog, ROOT, CATALOG_PATH } from './voice-catalog.mjs';
import { canonicalSpeaker, voiceSynthesisText, voiceTextKey } from '../src/game/voice-catalog.ts';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const HASH = /^[a-f0-9]{64}$/;
const MODEL = { engine: 'VoiceStudio VoxCPM2 sidecar', model: 'openbmb/VoxCPM2',
  revision: '32279effe8c19989596f05d353d1447f51d9e915', license: 'Apache-2.0' };
const codecByExtension = { '.ogg': ['vorbis', 'opus'], '.opus': ['opus'], '.mp3': ['mp3'] };
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const validDate = value => nonempty(value) && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));
const REVIEW_POLICIES = ['automated-transcript-and-signal', 'listening-reviewed'];
const ASR_NORMALIZATION = 'bbc-asr-words-v1';

export const VOICE_RELEASE_CONTRACT = {
  note: 'This describes required evidence fields, not completed or approved recordings.',
  manifest: { version: 1, catalogSha256: '<SHA-256 of catalog.json bytes>', castSha256: '<SHA-256 of cast.json bytes>',
    ...MODEL, seedApplied: false, reviewPolicy: 'automated-transcript-and-signal',
    asrPolicy: { normalization: ASR_NORMALIZATION, maxWordErrorRate: 0.2 },
    references: { '<actor>': { referenceId: '<actual fixed reference identity>', sha256: '<actual reference WAV SHA-256>',
      textSha256: '<SHA-256 of cast.referenceText>', directionSha256: '<SHA-256 of cast.actors[actor].direction>',
      noRealPersonReference: true, noOmniVoiceReference: true, reviewPolicy: 'automated-transcript-and-signal',
      review: '<hash-bound automated/reference transcript check; audio hash is reference WAV hash>',
      audition: { status: 'not-listened', audioSha256: '<reference WAV SHA-256>', actingReview: 'not-verified', accentReview: 'not-verified' } } },
    lines: { '<catalog key>': { path: 'clips/<key>.ogg', speaker: '<catalog speaker or canonical actor>', actor: '<catalog actor>',
      text: '<exact catalog subtitle>', synthesisText: '<exact catalog synthesisText>', textSha256: '<exact subtitle SHA-256>',
      referenceId: '<same actor reference identity>', referenceSha256: '<same actor reference SHA-256>',
      takeId: '<actual accepted take identity>', rawSha256: '<source WAV SHA-256>', generatedAt: '<actual ISO timestamp>',
      duration: '<actual compressed duration seconds>', sampleRate: 48000, channels: 1, codec: 'vorbis',
      sha256: '<actual compressed file SHA-256>', review: '<review object below>' } } },
  automatedReview: { acceptedForRelease: true, transcriptReview: 'verified', listeningReview: 'not-listened',
    transcriptMethod: 'asr', listeningMethod: 'none', reviewerType: 'tool',
    reviewedBy: '<actual ASR QA tool, not human>', reviewedAt: '<actual ISO timestamp>',
    audioSha256: '<reviewed audio SHA-256>', textSha256: '<exact subtitle SHA-256>',
    synthesisTextSha256: '<exact synthesis text SHA-256>',
    asr: { tool: '<actual independent recognizer>', version: '<actual tool version>', model: '<actual ASR model>', revision: '<actual ASR model revision/version>',
      language: '<actual recognition language>', parameters: { '<actual decoding parameter>': '<actual value>' },
      audioSha256: '<same compressed audio SHA-256>', expectedTextSha256: '<exact synthesis text SHA-256>',
      transcript: '<actual recognized text; never replace with the expected text>', passed: true, normalization: ASR_NORMALIZATION,
      diagnostics: { referenceWords: '<computed>', recognizedWords: '<computed>', editDistance: '<computed>', wordErrorRate: '<computed>' } },
    actingReview: 'not-verified', accentReview: 'not-verified' },
  listeningReviewedPolicy: { reviewPolicy: 'listening-reviewed', transcriptMethod: '<human or asr+listening>', listeningReview: 'approved',
    listeningMethod: 'listening', reviewerType: '<human or agent>', reviewedBy: '<actual listener>',
    note: 'Same hash/date bindings apply. ASR diagnostics are required for asr+listening. This policy must not label unlistened clips approved.' },
  mixedReviewedPolicy: { reviewPolicy: 'mixed-reviewed',
    note: 'Every clip declares its own automated-transcript-and-signal or listening-reviewed policy. Human adjudications retain the exact original automatedReview plus hash-bound user-chat humanApproval evidence; failed ASR is not relabelled passed. Reference auditions remain separate.' },
  limitations: 'ASR checks content within the declared word-error tolerance, not natural acting, character identity or accent. Reference audition status is recorded separately and may truthfully remain not-listened.',
};

function checkHash(value, label) { assert(typeof value === 'string' && HASH.test(value), `${label}: expected lowercase SHA-256`); }
function sameKeys(actual, expected, label) {
  assert(plain(actual), `${label}: expected an object`);
  const a = Object.keys(actual).sort(), b = [...expected].sort();
  assert.deepEqual(a, b, `${label}: missing or extra entries (partial catalogs cannot ship)`);
}

function validateAsrPolicy(policy, label) {
  assert(plain(policy) && policy.normalization === ASR_NORMALIZATION, `${label}: declared ASR normalization missing/mismatched`);
  assert(Number.isFinite(policy.maxWordErrorRate) && policy.maxWordErrorRate >= 0 && policy.maxWordErrorRate <= 0.25, `${label}: invalid ASR word-error threshold (0..0.25)`);
}

/** Punctuation/case/apostrophe normalization plus the one authored pronunciation
 * alias. No semantic rewrites or substitution of the expected transcript. */
export function normalizeVoiceTranscript(text) {
  assert(typeof text === 'string', 'ASR transcript must be text');
  return (text.normalize('NFKC').toLowerCase().replace(/[‘’]/g, "'")
    .replace(/\b(?:lothen|loathe[- ]en)\b/gi, 'lothen')
    .match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) ?? []);
}

export function voiceTranscriptDiagnostics(expected, recognized) {
  const reference = normalizeVoiceTranscript(expected), hypothesis = normalizeVoiceTranscript(recognized);
  assert(reference.length > 0 && hypothesis.length > 0, 'Empty expected/recognized speech transcript');
  assert(hypothesis.length <= Math.max(1000, reference.length * 5), 'ASR transcript is implausibly long');
  let previous = Array.from({ length: hypothesis.length + 1 }, (_, index) => index);
  for (let row = 1; row <= reference.length; row++) {
    const current = [row];
    for (let col = 1; col <= hypothesis.length; col++) current[col] = Math.min(current[col - 1] + 1,
      previous[col] + 1, previous[col - 1] + (reference[row - 1] === hypothesis[col - 1] ? 0 : 1));
    previous = current;
  }
  const editDistance = previous[hypothesis.length];
  return { referenceWords: reference.length, recognizedWords: hypothesis.length, editDistance, wordErrorRate: editDistance / reference.length };
}

function validateAsrEvidence(asr, { audioSha256, synthesisText, asrPolicy, label, requirePass = true }) {
  validateAsrPolicy(asrPolicy, label);
  assert(plain(asr), `${label}: actual independent ASR evidence missing`);
  for (const field of ['tool', 'version', 'model', 'revision', 'language']) assert(nonempty(asr[field]), `${label}: actual ASR ${field} missing`);
  assert(asr.model.toLowerCase() !== MODEL.model.toLowerCase() && !/voxcpm/i.test(asr.tool + ' ' + asr.model), `${label}: synthesis model is not an independent recognizer`);
  assert(plain(asr.parameters) && Object.keys(asr.parameters).length, `${label}: actual ASR decoding parameters missing`);
  assert.equal(asr.audioSha256, audioSha256, `${label}: ASR belongs to different audio`);
  assert.equal(asr.expectedTextSha256, sha(synthesisText), `${label}: ASR belongs to different synthesis text`);
  assert.equal(asr.normalization, asrPolicy.normalization, `${label}: ASR normalization differs from declared policy`);
  if (requirePass) assert.equal(asr.passed, true, `${label}: ASR pending/failed`);
  const actual = voiceTranscriptDiagnostics(synthesisText, asr.transcript);
  assert(plain(asr.diagnostics), `${label}: ASR transcript diagnostics missing`);
  for (const field of ['referenceWords', 'recognizedWords', 'editDistance']) assert.equal(asr.diagnostics[field], actual[field], `${label}: stale/incorrect ASR ${field}`);
  assert(Number.isFinite(asr.diagnostics.wordErrorRate) && Math.abs(asr.diagnostics.wordErrorRate - actual.wordErrorRate) <= 0.000001, `${label}: stale/incorrect ASR word error rate`);
  assert.equal(asr.passed, actual.wordErrorRate <= asrPolicy.maxWordErrorRate, `${label}: ASR result conflicts with actual diagnostics`);
  if (requirePass) assert(actual.wordErrorRate <= asrPolicy.maxWordErrorRate, `${label}: actual ASR transcript fails declared error threshold`);
}

/** A real human verdict may resolve an ASR disagreement, but must retain the
 * original result and identify the precise chat approval. No ASR pass is made. */
function validateListeningAdjudication(review, options) {
  const { label, audioSha256, text, synthesisText } = options;
  const evidence = review.humanApproval, original = review.automatedReview;
  assert(plain(evidence) && evidence.kind === 'user-chat', `${label}: actual user approval evidence missing`);
  assert(nonempty(evidence.threadId) && nonempty(evidence.statement), `${label}: approval chat/statement missing`);
  assert.equal(evidence.scope, 'transcript-and-listening', `${label}: approval scope differs`);
  assert(validDate(evidence.recordedAt) && evidence.recordedAt === review.reviewedAt, `${label}: approval timestamp differs`);
  checkHash(evidence.reviewPageSha256, `${label} review page`);
  assert.equal(review.reviewerType, 'human', `${label}: chat approval is human, not agent listening`);
  assert.equal(review.transcriptMethod, 'human', `${label}: human verdict must not relabel ASR`);
  assert(plain(original), `${label}: original automated result missing`);
  assert.equal(original.reviewerType, 'tool', `${label}: original automatic reviewer differs`);
  assert.equal(original.transcriptMethod, 'asr', `${label}: original ASR method missing`);
  assert.equal(original.listeningReview, 'not-listened', `${label}: original result was not a listening review`);
  assert.equal(original.listeningMethod, 'none', `${label}: original listening method differs`);
  assert(nonempty(original.reviewedBy) && validDate(original.reviewedAt), `${label}: original reviewer/time missing`);
  assert.equal(original.audioSha256, audioSha256, `${label}: original result belongs to another audio`);
  assert.equal(original.textSha256, sha(text), `${label}: original result belongs to another subtitle`);
  assert.equal(original.synthesisTextSha256, sha(synthesisText), `${label}: original result belongs to another synthesis text`);
  assert.deepEqual(review.asr, original.asr, `${label}: original ASR evidence changed`);
  assert.deepEqual(review.signal, original.signal, `${label}: original signal evidence changed`);
  assert.equal(original.signal?.passed, true, `${label}: human word approval cannot bypass a failed signal check`);
  validateAsrEvidence(original.asr, { ...options, requirePass: false });
  assert.equal(original.acceptedForRelease, original.asr.passed, `${label}: original acceptance differs`);
  assert.equal(original.transcriptReview, original.asr.passed ? 'verified' : 'failed', `${label}: original transcript result differs`);
  for (const field of ['actingReview', 'accentReview'])
    assert.equal(review[field], 'not-verified', `${label}: word/listening approval does not certify ${field}`);
}

export function validateVoiceReview(review, { audioSha256, text, synthesisText, label, reviewPolicy, asrPolicy }) {
  assert(REVIEW_POLICIES.includes(reviewPolicy), `${label}: declared review policy missing/unknown`);
  assert(plain(review), `${label}: missing review evidence`);
  if (review.reviewPolicy !== undefined) assert.equal(review.reviewPolicy, reviewPolicy, `${label}: review policy conflicts with declared policy`);
  assert.equal(review.acceptedForRelease, true, `${label}: not accepted for release`);
  assert.equal(review.transcriptReview, 'verified', `${label}: transcript review pending/failed`);
  assert(nonempty(review.reviewedBy), `${label}: actual reviewer missing`);
  assert(validDate(review.reviewedAt), `${label}: actual review timestamp missing`);
  assert.equal(review.audioSha256, audioSha256, `${label}: review belongs to different audio`);
  assert.equal(review.textSha256, sha(text), `${label}: review belongs to different subtitle text`);
  assert.equal(review.synthesisTextSha256, sha(synthesisText), `${label}: review belongs to different synthesis text`);
  if (reviewPolicy === 'automated-transcript-and-signal') {
    assert.equal(review.reviewerType, 'tool', `${label}: automated review must identify a tool, not a human`);
    assert(!/\bhuman\b/i.test(review.reviewedBy), `${label}: automated review cannot claim a human reviewer`);
    assert.equal(review.transcriptMethod, 'asr', `${label}: automated policy requires independent ASR`);
    assert.equal(review.listeningReview, 'not-listened', `${label}: automated policy must not imply a listening review`);
    assert.equal(review.listeningMethod, 'none', `${label}: automated policy must not imply a listening method`);
    for (const field of ['actingReview', 'accentReview']) assert(review[field] === undefined || review[field] === 'not-verified', `${label}: ASR does not verify ${field}`);
    validateAsrEvidence(review.asr, { audioSha256, synthesisText, asrPolicy, label });
  } else {
    assert.equal(review.listeningReview, 'approved', `${label}: listening-reviewed policy requires actual listening approval`);
    assert.equal(review.listeningMethod, 'listening', `${label}: signal metrics are not listening`);
    assert(['human', 'agent'].includes(review.reviewerType), `${label}: actual listener type missing`);
    assert(['human', 'asr+listening'].includes(review.transcriptMethod), `${label}: invalid listening-reviewed transcript method`);
    if (review.transcriptMethod === 'asr+listening') validateAsrEvidence(review.asr, { audioSha256, synthesisText, asrPolicy, label });
    if (review.humanApproval !== undefined || review.automatedReview !== undefined)
      validateListeningAdjudication(review, { audioSha256, text, synthesisText, asrPolicy, label });
  }
}

function validateReferenceAudition(audition, sha256, label) {
  assert(plain(audition), `${label}: truthful separate actor-reference audition status missing`);
  assert.equal(audition.audioSha256, sha256, `${label}: audition record belongs to different reference`);
  assert(['not-listened', 'listened'].includes(audition.status), `${label}: invalid audition status`);
  if (audition.status === 'not-listened') {
    assert.equal(audition.actingReview, 'not-verified', `${label}: unlistened reference cannot claim acting verification`);
    assert.equal(audition.accentReview, 'not-verified', `${label}: unlistened reference cannot claim accent verification`);
  } else {
    assert(['human', 'agent'].includes(audition.reviewerType) && nonempty(audition.reviewedBy) && validDate(audition.reviewedAt), `${label}: actual audition reviewer/time missing`);
    for (const field of ['actingReview', 'accentReview']) assert(['not-verified', 'acceptable', 'unacceptable'].includes(audition[field]), `${label}: invalid ${field}`);
    assert(audition.actingReview !== 'unacceptable' && audition.accentReview !== 'unacceptable', `${label}: reference has an explicit failed audition`);
  }
}

/** Only local relative assets under clips/. URL encoding, traversal, symlinks
 * outside the voice directory and noncompressed WAV placeholders are refused. */
export function validateVoiceClipPath(value) {
  assert(nonempty(value) && value === value.trim(), 'Invalid voice path');
  assert(!/[\\:%?#\u0000-\u001f]/.test(value), `Unsafe voice path: ${value}`);
  const parts = value.split('/');
  assert(parts[0] === 'clips' && parts.length >= 2 && parts.every(part => /^[a-z0-9][a-z0-9._-]*$/.test(part) && part !== '.' && part !== '..'), `Unsafe/nonportable voice path: ${value}`);
  const extension = path.posix.extname(value).toLowerCase();
  assert(Object.hasOwn(codecByExtension, extension), `Voice must be compressed Ogg/Opus/MP3, not a silent WAV placeholder: ${value}`);
  return extension;
}

export function validateVoiceMetadata(catalog, cast, manifest, { catalogSha256, castSha256 }) {
  assert.equal(catalog.version, 1); assert.equal(cast.version, 1); assert.equal(manifest.version, 1);
  assert.equal(manifest.catalogSha256, catalogSha256, 'Manifest belongs to stale catalog bytes');
  assert.equal(manifest.castSha256, castSha256, 'Manifest belongs to stale cast bytes');
  for (const [field, expected] of Object.entries(MODEL)) {
    assert.equal(cast[field], expected, `Unreviewed cast ${field}`);
    assert.equal(manifest[field], expected, `Unreviewed manifest ${field}`);
  }
  assert.equal(manifest.seedApplied, false, 'Installed sidecar does not apply seeds; do not claim deterministic synthesis');
  assert([...REVIEW_POLICIES, 'mixed-reviewed'].includes(manifest.reviewPolicy), 'Manifest reviewPolicy missing/unknown');
  if (manifest.reviewPolicy !== 'listening-reviewed') validateAsrPolicy(manifest.asrPolicy, 'Manifest');
  assert(nonempty(cast.referenceText), 'Fixed reference transcript missing');
  const actors = catalog.actors.map(actor => actor.id);
  sameKeys(cast.actors, actors, 'cast.actors'); sameKeys(manifest.references, actors, 'manifest.references');
  sameKeys(manifest.lines, catalog.lines.map(line => line.key), 'manifest.lines');
  const referenceIds = new Set(), referenceHashes = new Set(), takeIds = new Set(), paths = new Set(), audioHashes = new Set();
  for (const actor of actors) {
    const reference = manifest.references[actor], direction = cast.actors[actor].direction;
    assert(plain(reference) && nonempty(direction), `${actor}: missing reference/cast direction`);
    assert(nonempty(reference.referenceId), `${actor}: actual reference identity missing`);
    assert(!referenceIds.has(reference.referenceId), `${actor}: a different character already owns this reference identity`);
    referenceIds.add(reference.referenceId); checkHash(reference.sha256, `${actor} reference`);
    assert(!referenceHashes.has(reference.sha256), `${actor}: different actors must have separate fixed synthetic references`);
    referenceHashes.add(reference.sha256);
    assert.equal(reference.textSha256, sha(cast.referenceText), `${actor}: stale reference transcript`);
    assert.equal(reference.directionSha256, sha(direction), `${actor}: stale cast direction`);
    assert.equal(reference.noRealPersonReference, true, `${actor}: new synthetic reference provenance missing`);
    assert.equal(reference.noOmniVoiceReference, true, `${actor}: noncommercial reference provenance missing`);
    assert(REVIEW_POLICIES.includes(reference.reviewPolicy), `${actor}: reference transcript policy missing/unknown`);
    validateVoiceReview(reference.review, { audioSha256: reference.sha256, text: cast.referenceText, synthesisText: cast.referenceText,
      label: `${actor} reference`, reviewPolicy: reference.reviewPolicy, asrPolicy: manifest.asrPolicy });
    validateReferenceAudition(reference.audition, reference.sha256, `${actor} reference`);
  }
  for (const expected of catalog.lines) {
    const key = expected.key, line = manifest.lines[key], label = `Voice ${key}`;
    assert(plain(line), `${label}: invalid line`);
    if (manifest.reviewPolicy === 'mixed-reviewed') {
      assert(REVIEW_POLICIES.includes(line.reviewPolicy), `${label}: mixed manifest needs an explicit clip policy`);
      if (line.reviewPolicy === 'listening-reviewed')
        assert(plain(line.review?.humanApproval) && plain(line.review?.automatedReview), `${label}: mixed human review needs actual approval and original evidence`);
    } else if (line.reviewPolicy !== undefined) assert.equal(line.reviewPolicy, manifest.reviewPolicy, `${label}: clip policy conflicts with manifest`);
    assert.equal(expected.id, key, `${label}: invalid catalog identity`);
    assert.equal(voiceTextKey(expected.speaker, expected.text), key, `${label}: catalog key differs from shared runtime helper`);
    assert.equal(canonicalSpeaker(expected.speaker), expected.actor, `${label}: catalog actor differs from shared runtime helper`);
    assert.equal(expected.textSha256, sha(expected.text), `${label}: stale catalog text hash`);
    assert.equal(expected.synthesisText, voiceSynthesisText(expected.text), `${label}: unauthorized/stale pronunciation overlay`);
    assert.equal(line.actor, expected.actor, `${label}: wrong actor`);
    assert(typeof line.speaker === 'string' && canonicalSpeaker(line.speaker) === expected.actor, `${label}: wrong speaker identity`);
    assert.equal(voiceTextKey(line.speaker, line.text), key, `${label}: manifest key differs from shared runtime helper`);
    assert.equal(line.text, expected.text, `${label}: subtitle changed`);
    assert.equal(line.synthesisText, expected.synthesisText, `${label}: synthesis text/author pronunciation overlay changed`);
    assert.equal(line.textSha256, expected.textSha256, `${label}: stale exact-text hash`);
    const reference = manifest.references[expected.actor];
    assert.equal(line.referenceId, reference.referenceId, `${label}: wrong fixed reference identity`);
    assert.equal(line.referenceSha256, reference.sha256, `${label}: wrong fixed reference hash`);
    assert(nonempty(line.takeId) && !takeIds.has(line.takeId), `${label}: missing/duplicate actual take identity`); takeIds.add(line.takeId);
    checkHash(line.rawSha256, `${label} source WAV`); checkHash(line.sha256, `${label} compressed audio`);
    assert(validDate(line.generatedAt), `${label}: actual generation timestamp missing`);
    assert(Number.isFinite(line.duration) && line.duration > 0 && line.duration <= 300, `${label}: invalid/oversize duration`);
    assert.equal(line.sampleRate, 48000, `${label}: expected 48 kHz source-compatible compressed speech`);
    assert.equal(line.channels, 1, `${label}: expected mono speech before spatial positioning`);
    const extension = validateVoiceClipPath(line.path);
    assert(codecByExtension[extension].includes(line.codec), `${label}: codec/extension mismatch`);
    assert(!paths.has(line.path.toLowerCase()), `${label}: duplicate clip path`); paths.add(line.path.toLowerCase());
    assert(!audioHashes.has(line.sha256), `${label}: duplicate recording cannot stand in for a different line/actor`); audioHashes.add(line.sha256);
    validateVoiceReview(line.review, { audioSha256: line.sha256, text: line.text, synthesisText: line.synthesisText,
      label, reviewPolicy: line.reviewPolicy ?? manifest.reviewPolicy, asrPolicy: manifest.asrPolicy });
  }
}

async function capture(program, args, limit = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks = []; let length = 0, stderr = '', failed;
    const timer = setTimeout(() => { failed = new Error(`${path.basename(program)} timed out`); child.kill(); }, 45000);
    child.stdout.on('data', bytes => { length += bytes.length; if (length > limit) { failed = new Error('Media inspector output limit exceeded'); child.kill(); } else chunks.push(bytes); });
    child.stderr.on('data', bytes => { stderr = (stderr + bytes.toString()).slice(-5000); });
    child.on('error', error => { clearTimeout(timer); reject(new Error(`${program}: ${error.message}`)); });
    child.on('close', code => { clearTimeout(timer); if (failed || code !== 0) reject(failed ?? new Error(`${path.basename(program)} failed (${code}): ${stderr}`)); else resolve(Buffer.concat(chunks)); });
  });
}

/** Independent compressed decode; measurements supplement the hash-bound ASR
 * or declared listening evidence. No listening approval is inferred. Sequential
 * and bounded to remain usable on low-memory build machines. */
export async function inspectVoiceClip(file, { ffmpeg, ffprobe }) {
  const probe = JSON.parse((await capture(ffprobe, ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,sample_rate,channels,duration:format=duration', '-of', 'json', '-i', file])).toString('utf8'));
  assert.equal(probe.streams?.length, 1, `${file}: must contain exactly one audio stream`);
  const stream = probe.streams[0]; assert.equal(stream.codec_type, 'audio', `${file}: no audio stream`);
  const bytes = await capture(ffmpeg, ['-nostdin', '-v', 'error', '-xerror', '-err_detect', 'explode', '-i', file, '-map', '0:a:0', '-f', 'f32le', '-acodec', 'pcm_f32le', '-ar', '16000', '-ac', '1', 'pipe:1'], 20 * 1024 * 1024);
  assert(bytes.length > 0 && bytes.length % 4 === 0, `${file}: empty/invalid decoded PCM`);
  const samples = bytes.length / 4, duration = samples / 16000;
  let peak = 0, squares = 0, clipped = 0, active = 0, blockSquares = 0, blockCount = 0;
  for (let i = 0; i < samples; i++) {
    const value = bytes.readFloatLE(i * 4); if (!Number.isFinite(value)) throw new Error(`${file}: nonfinite decoded sample`);
    peak = Math.max(peak, Math.abs(value)); squares += value * value; if (Math.abs(value) >= 0.9999) clipped++;
    blockSquares += value * value; blockCount++;
    if (blockCount === 320 || i === samples - 1) { if (Math.sqrt(blockSquares / blockCount) >= 0.005) active += blockCount; blockSquares = blockCount = 0; }
  }
  const rms = Math.sqrt(squares / samples), activeFraction = active / samples, clippedFraction = clipped / samples;
  assert(peak >= 0.015 && rms >= 0.0024 && activeFraction >= 0.08, `${file}: silent/near-silent placeholder or excessive silence`);
  assert(clippedFraction <= 0.005, `${file}: excessive waveform clipping`);
  return { codec: stream.codec_name, sampleRate: Number(stream.sample_rate), channels: stream.channels,
    duration, containerDuration: Number(stream.duration ?? probe.format?.duration), peak, rms, activeFraction, clippedFraction };
}

export async function validateVoiceAssets({ root = ROOT, ffmpeg = process.env.BBC_VOICE_FFMPEG || 'ffmpeg', ffprobe = process.env.BBC_VOICE_FFPROBE || 'ffprobe' } = {}) {
  const voiceRoot = path.resolve(root, 'assets/audio/voices'), catalogFile = path.resolve(root, CATALOG_PATH);
  const [catalogBytes, castBytes, manifestBytes] = await Promise.all([readFile(catalogFile), readFile(path.join(voiceRoot, 'cast.json')), readFile(path.join(voiceRoot, 'manifest.json'))]);
  const catalog = JSON.parse(catalogBytes), cast = JSON.parse(castBytes), manifest = JSON.parse(manifestBytes);
  const actual = await buildVoiceCatalog({ root });
  assert.equal(catalogBytes.toString('utf8'), serializeVoiceCatalog(actual), 'Catalog stale against runtime/source/key helper: regenerate and review before release');
  const catalogSha256 = sha(catalogBytes), castSha256 = sha(castBytes);
  validateVoiceMetadata(catalog, cast, manifest, { catalogSha256, castSha256 });
  const realRoot = await realpath(voiceRoot); let bytesTotal = 0, durationTotal = 0;
  for (const expected of catalog.lines) {
    const line = manifest.lines[expected.key], file = path.resolve(voiceRoot, ...line.path.split('/')), real = await realpath(file);
    assert(real.startsWith(realRoot + path.sep), `${line.path}: recording escapes voice asset root`);
    const info = await stat(real); assert(info.isFile() && info.size > 128 && info.size <= 8 * 1024 * 1024, `${line.path}: invalid/oversize audio file`);
    assert.equal(sha(await readFile(real)), line.sha256, `${line.path}: compressed asset SHA-256 mismatch`);
    const media = await inspectVoiceClip(real, { ffmpeg, ffprobe });
    assert.equal(media.codec, line.codec, `${line.path}: actual codec differs`);
    assert.equal(media.sampleRate, line.sampleRate, `${line.path}: actual sample rate differs`);
    assert.equal(media.channels, line.channels, `${line.path}: actual channel count differs`);
    const tolerance = Math.max(0.08, media.duration * 0.01);
    assert(Math.abs(media.duration - line.duration) <= tolerance, `${line.path}: actual duration differs`);
    assert(Number.isFinite(media.containerDuration) && Math.abs(media.containerDuration - line.duration) <= tolerance, `${line.path}: container duration differs`);
    const words = line.synthesisText.split(/\s+/).filter(Boolean).length;
    assert(media.duration >= Math.max(0.15, words * 0.055) && media.duration <= Math.max(5, words * 1.6 + 3), `${line.path}: implausible speech length`);
    bytesTotal += info.size; durationTotal += media.duration;
  }
  return { version: 1, passed: true, catalogSha256, castSha256, manifestSha256: sha(manifestBytes),
    lines: catalog.lines.length, occurrences: catalog.summary.occurrences, actors: catalog.actors.length,
    reviewPolicy: manifest.reviewPolicy, listeningReviewedClips: Object.values(manifest.lines).filter(line => line.review.listeningReview === 'approved').length,
    asrVerifiedClips: Object.values(manifest.lines).filter(line => ['asr', 'asr+listening'].includes(line.review.transcriptMethod)).length,
    referenceAuditions: { listened: Object.values(manifest.references).filter(reference => reference.audition.status === 'listened').length,
      notListened: Object.values(manifest.references).filter(reference => reference.audition.status === 'not-listened').length },
    limitations: 'Automated ASR/signal validation is not natural acting, accent or character-identity verification. Listening/reference audition counts above are declared evidence, not inferred from ASR.',
    compressedBytes: bytesTotal, seconds: durationTotal, checks: ['runtime-catalog-exact', 'full-cast-and-line-coverage', 'fixed-synthetic-reference-provenance',
      'exact-text-and-author-pronunciation', 'declared-review-policy-and-hash-bound-transcript-evidence', 'separate-truthful-reference-auditions',
      'compressed-file-sha256', 'independent-decode', 'non-silence-and-signal', 'duration-and-format'] };
}

function selfTest() {
  const text = 'Keep the Lothen close.', synthesisText = 'Keep the loathe-en close.', audioSha256 = sha('unit fixture only, not a voice recording');
  const asrPolicy = { normalization: ASR_NORMALIZATION, maxWordErrorRate: 0.2 };
  const makeReview = (audio, original, spoken) => ({
    acceptedForRelease: true, transcriptReview: 'verified', listeningReview: 'not-listened', transcriptMethod: 'asr', listeningMethod: 'none', reviewerType: 'tool',
    reviewedBy: 'unit ASR fixture tool', reviewedAt: '2026-10-15T00:00:00Z', audioSha256: audio, textSha256: sha(original), synthesisTextSha256: sha(spoken),
    actingReview: 'not-verified', accentReview: 'not-verified',
    asr: { tool: 'unit independent recognizer fixture', version: 'unit-version', model: 'unit-ASR-model', revision: 'unit-ASR-revision', language: 'en',
      parameters: { beam_size: 1 }, audioSha256: audio, expectedTextSha256: sha(spoken), transcript: spoken, passed: true,
      normalization: ASR_NORMALIZATION, diagnostics: voiceTranscriptDiagnostics(spoken, spoken) },
  });
  const valid = makeReview(audioSha256, text, synthesisText);
  const options = { audioSha256, text, synthesisText, label: 'test fixture', reviewPolicy: 'automated-transcript-and-signal', asrPolicy };
  validateVoiceReview(valid, options);
  for (const changed of [{ acceptedForRelease: false }, { transcriptReview: 'pending' }, { listeningReview: 'pending' }, { listeningReview: 'approved' }, { audioSha256: sha('stale') },
    { textSha256: sha('stale') }, { synthesisTextSha256: sha('stale') }, { listeningMethod: 'listening' }, { reviewedBy: '' }, { reviewedBy: 'human' },
    { reviewerType: 'human' }, { transcriptMethod: 'human' }, { actingReview: 'acceptable' }, { accentReview: 'acceptable' }, { asr: undefined }]) {
    assert.throws(() => validateVoiceReview({ ...valid, ...changed }, options));
  }
  const asrFailures = [
    copy => { copy.passed = false; },
    copy => { copy.audioSha256 = sha('different audio'); },
    copy => { copy.expectedTextSha256 = sha('different expected words'); },
    copy => { copy.model = MODEL.model; },
    copy => { copy.revision = ''; },
    copy => { copy.normalization = 'unreviewed-normalizer'; },
    copy => { copy.transcript = ''; },
    copy => { copy.transcript = 'Utterly unrelated words.'; copy.diagnostics = voiceTranscriptDiagnostics(synthesisText, copy.transcript); },
    copy => { copy.diagnostics.wordErrorRate = 0.1; },
    copy => { copy.diagnostics.editDistance = 1; },
  ];
  for (const change of asrFailures) { const copy = structuredClone(valid); change(copy.asr); assert.throws(() => validateVoiceReview(copy, options)); }
  assert.deepEqual(voiceTranscriptDiagnostics("The Lothen’s light.", "the loathe-en's light"), { referenceWords: 3, recognizedWords: 3, editDistance: 0, wordErrorRate: 0 });
  const listened = { ...valid, listeningReview: 'approved', listeningMethod: 'listening', reviewerType: 'agent', transcriptMethod: 'asr+listening', reviewedBy: 'unit listener fixture' };
  validateVoiceReview(listened, { ...options, reviewPolicy: 'listening-reviewed' });
  assert.throws(() => validateVoiceReview(listened, options));
  assert.throws(() => validateVoiceReview(valid, { ...options, reviewPolicy: 'listening-reviewed' }));
  assert.throws(() => validateVoiceReview(valid, { ...options, reviewPolicy: undefined }));
  assert.equal(validateVoiceClipPath('clips/line.ogg'), '.ogg');
  for (const file of ['../line.ogg', 'clips/../line.ogg', 'clips/%2e%2e/line.ogg', 'https://example.com/line.ogg', 'clips/line.wav', 'clips\\line.ogg', 'clips//line.ogg']) assert.throws(() => validateVoiceClipPath(file));
  const actor = 'natalie', key = voiceTextKey(actor, text), referenceHash = sha('unit reference fixture only');
  const cast = { version: 1, ...MODEL, referenceText: 'Unit fixture reference transcript.', actors: { [actor]: { direction: 'Unit fixture direction.' } } };
  const catalog = { version: 1, actors: [{ id: actor }], lines: [{ id: key, key, speaker: 'Natalie', actor, text, synthesisText, textSha256: sha(text), occurrences: [] }] };
  const referenceReview = makeReview(referenceHash, cast.referenceText, cast.referenceText);
  const manifest = { version: 1, ...MODEL, seedApplied: false, reviewPolicy: 'automated-transcript-and-signal', asrPolicy,
    catalogSha256: sha('catalog fixture'), castSha256: sha('cast fixture'),
    references: { [actor]: { referenceId: 'unit-reference', sha256: referenceHash, textSha256: sha(cast.referenceText), directionSha256: sha(cast.actors[actor].direction),
      noRealPersonReference: true, noOmniVoiceReference: true, reviewPolicy: 'automated-transcript-and-signal', review: referenceReview,
      audition: { status: 'not-listened', audioSha256: referenceHash, actingReview: 'not-verified', accentReview: 'not-verified' } } },
    lines: { [key]: { path: 'clips/fixture.ogg', speaker: 'Natalie', actor, text, synthesisText, textSha256: sha(text), referenceId: 'unit-reference', referenceSha256: referenceHash,
      takeId: 'unit-take', rawSha256: sha('unit source fixture'), generatedAt: '2026-10-15T00:00:00Z', duration: 2, sampleRate: 48000, channels: 1, codec: 'vorbis', sha256: audioSha256, review: valid } } };
  const hashes = { catalogSha256: manifest.catalogSha256, castSha256: manifest.castSha256 };
  validateVoiceMetadata(catalog, cast, manifest, hashes);
  const failures = [
    copy => { copy.lines = {}; },
    copy => { copy.lines.extra = copy.lines[key]; },
    copy => { copy.lines[key].text += ' '; },
    copy => { copy.lines[key].speaker = 'Christian'; },
    copy => { copy.lines[key].textSha256 = sha('stale'); },
    copy => { copy.lines[key].referenceSha256 = sha('wrong reference'); },
    copy => { copy.lines[key].synthesisText = text; },
    copy => { copy.catalogSha256 = sha('stale catalog'); },
    copy => { copy.castSha256 = sha('stale cast'); },
    copy => { copy.references[actor].noOmniVoiceReference = false; },
    copy => { copy.references[actor].review.listeningReview = 'pending'; },
    copy => { copy.references[actor].review.asr.passed = false; },
    copy => { copy.references[actor].audition.actingReview = 'acceptable'; },
    copy => { copy.reviewPolicy = 'listening-reviewed'; },
    copy => { copy.reviewPolicy = 'unknown'; },
    copy => { copy.reviewPolicy = 'mixed-reviewed'; },
    copy => { copy.asrPolicy.maxWordErrorRate = 1; },
    copy => { copy.lines[key].reviewPolicy = 'listening-reviewed'; },
    copy => { copy.lines[key].review.acceptedForRelease = false; },
  ];
  for (const change of failures) { const copy = structuredClone(manifest); change(copy); assert.throws(() => validateVoiceMetadata(catalog, cast, copy, hashes)); }
  const wrongKey = structuredClone(catalog); wrongKey.lines[0].key = wrongKey.lines[0].id = 'stale-key';
  const corresponding = structuredClone(manifest); corresponding.lines = { 'stale-key': corresponding.lines[key] };
  assert.throws(() => validateVoiceMetadata(wrongKey, cast, corresponding, hashes));
  const listeningManifest = structuredClone(manifest); listeningManifest.reviewPolicy = 'listening-reviewed'; listeningManifest.lines[key].review = listened;
  validateVoiceMetadata(catalog, cast, listeningManifest, hashes);
  // A reference can be truthfully unlistened even when final clips were heard:
  // reference audition is separate, not an invented all-reference obligation.
  assert.equal(listeningManifest.references[actor].audition.status, 'not-listened');
  console.log('Voice asset checker self-test passed: truthful automated ASR/signal and listening-reviewed policy paths, actual transcript diagnostics, pending/corruption/provenance failures, separate reference auditions, full coverage and shared hashes/keys. Fixtures only; no audio or listening approval was produced.');
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--contract') { console.log(JSON.stringify(VOICE_RELEASE_CONTRACT, null, 2)); return; }
  if (args.length === 1 && args[0] === '--self-test') { selfTest(); return; }
  const options = {};
  for (let i = 0; i < args.length; i++) {
    assert(['--ffmpeg', '--ffprobe'].includes(args[i]) && nonempty(args[i + 1]), 'Use --ffmpeg PATH --ffprobe PATH, --contract or --self-test');
    options[args[i].slice(2)] = args[++i];
  }
  console.log(JSON.stringify(await validateVoiceAssets(options), null, 2));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(error => { console.error(error.message); process.exitCode = 1; });
