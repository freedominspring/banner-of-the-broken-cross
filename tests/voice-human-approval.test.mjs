import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { assembleVoiceManifest } from '../scripts/voice-pack.mjs';
import { voiceTranscriptDiagnostics } from '../scripts/voice-assets-check.mjs';
import { voiceSynthesisText, voiceTextKey } from '../src/game/voice-catalog.ts';

// In-memory metadata only: these hashes identify fixture strings, never speech.
const sha = value => createHash('sha256').update(value).digest('hex');
const automatedPolicy = 'automated-transcript-and-signal';
const generatedAt = '2026-10-15T00:00:00Z';
const reviewedAt = '2026-10-16T12:00:00Z';

function automatedReview(audioSha256, text, synthesisText, transcript = synthesisText) {
  const diagnostics = voiceTranscriptDiagnostics(synthesisText, transcript);
  const passed = diagnostics.wordErrorRate <= 0.2;
  return {
    acceptedForRelease: passed, transcriptReview: passed ? 'verified' : 'failed',
    transcriptMethod: 'asr', listeningReview: 'not-listened', listeningMethod: 'none',
    reviewerType: 'tool', reviewedBy: 'unit independent ASR fixture', reviewedAt: generatedAt,
    audioSha256, textSha256: sha(text), synthesisTextSha256: sha(synthesisText),
    actingReview: 'not-verified', accentReview: 'not-verified',
    signal: { duration: 2, peak: 0.5, rms: 0.1, activeFraction: 0.8, clippedFraction: 0, passed: true },
    asr: { tool: 'independent fixture', version: 'unit', model: 'unit ASR', revision: 'unit revision',
      language: 'en', parameters: { beam_size: 5, initial_prompt: null }, audioSha256,
      expectedTextSha256: sha(synthesisText), transcript, passed, normalization: 'bbc-asr-words-v1', diagnostics },
  };
}

function listeningEntry(f, key) {
  const qa = f.reviews.entries[key], original = qa.review;
  return {
    rawSha256: qa.rawSha256, referenceSha256: f.takes.lines[key].referenceSha256,
    audioSha256: qa.audioSha256,
    review: {
      ...structuredClone(original), acceptedForRelease: true, transcriptReview: 'verified',
      transcriptMethod: 'human', listeningReview: 'approved', listeningMethod: 'listening',
      reviewerType: 'human', reviewedBy: 'User in originating chat', reviewedAt,
      actingReview: 'not-verified', accentReview: 'not-verified',
      automatedReview: structuredClone(original),
      humanApproval: { kind: 'user-chat', threadId: 'thread-id',
        statement: 'Approved for this test fixture.', recordedAt: reviewedAt,
        scope: 'transcript-and-listening', reviewPageSha256: sha('fixture review page') },
    },
  };
}

function fixture({ humanApproved = true } = {}) {
  const model = { engine: 'VoiceStudio VoxCPM2 sidecar', model: 'openbmb/VoxCPM2',
    revision: '32279effe8c19989596f05d353d1447f51d9e915', license: 'Apache-2.0' };
  const actor = 'christian', referenceText = 'Unit reference fixture.';
  const referenceHash = sha('fixture reference, not speech');
  const cast = { version: 1, ...model, referenceText, actors: { [actor]: { direction: 'unit direction' } } };
  const lines = ['Keep the Lothen light close.', 'Follow the road.'].map(text => {
    const key = voiceTextKey(actor, text);
    return { id: key, key, speaker: 'Christian', actor, text, synthesisText: voiceSynthesisText(text), textSha256: sha(text) };
  });
  const catalog = { version: 1, actors: [{ id: actor }], lines };
  const takes = { ...model, seedApplied: false, references: { [actor]: {
    referenceId: 'fixture-christian', sha256: referenceHash, text: referenceText,
    direction: cast.actors[actor].direction, noRealPersonReference: true, noOmniVoiceReference: true,
  } }, lines: {} };
  const reviews = { reviewPolicy: automatedPolicy,
    asrPolicy: { normalization: 'bbc-asr-words-v1', maxWordErrorRate: 0.2 }, entries: {
      [`reference:${actor}`]: { rawSha256: referenceHash, audioSha256: referenceHash,
        review: automatedReview(referenceHash, referenceText, referenceText) },
    } };
  for (const [index, line] of lines.entries()) {
    const rawSha256 = sha(`fixture raw ${index}, not speech`), audioSha256 = sha(`fixture encoded ${index}, not speech`);
    takes.lines[line.key] = { ...line, sha256: rawSha256, referenceSha256: referenceHash, generatedAt };
    reviews.entries[line.key] = { rawSha256, audioSha256,
      review: automatedReview(audioSha256, line.text, line.synthesisText,
        humanApproved && index === 0 ? 'Unrelated recognition fixture.' : line.synthesisText) };
  }
  const f = { actor, key: lines[0].key, automaticKey: lines[1].key, catalog, cast, takes, reviews,
    hashes: { catalogSha256: sha('fixture catalog'), castSha256: sha('fixture cast') }, listeningReviews: null };
  if (humanApproved) f.listeningReviews = { version: 1, entries: { [f.key]: listeningEntry(f, f.key) } };
  return f;
}

const assemble = f => assembleVoiceManifest(f.catalog, f.cast, f.takes, f.reviews, f.hashes, f.listeningReviews);
const humanReview = f => f.listeningReviews.entries[f.key].review;

test('packs a human-approved ASR failure alongside an untouched automated clip without rewriting evidence', () => {
  const f = fixture(), before = structuredClone(f), manifest = assemble(f);
  const clip = manifest.lines[f.key], original = f.reviews.entries[f.key].review;
  assert.equal(manifest.reviewPolicy, 'mixed-reviewed');
  assert.equal(clip.reviewPolicy, 'listening-reviewed');
  assert.deepEqual(clip.review, humanReview(f));
  assert.deepEqual(clip.review.automatedReview, original);
  assert.deepEqual(clip.review.asr, original.asr);
  assert.equal(clip.review.asr.passed, false);
  assert(clip.review.asr.diagnostics.wordErrorRate > f.reviews.asrPolicy.maxWordErrorRate);
  assert.equal(clip.review.automatedReview.acceptedForRelease, false);
  assert.equal(clip.review.automatedReview.transcriptReview, 'failed');
  assert.deepEqual(clip.review.signal, original.signal);
  for (const field of ['text', 'synthesisText', 'textSha256', 'referenceSha256']) {
    assert.equal(clip[field], f.takes.lines[f.key][field]);
  }
  assert.notEqual(clip.text, clip.synthesisText, 'subtitle and authored pronunciation hashes must stay distinct');
  assert.equal(clip.rawSha256, f.takes.lines[f.key].sha256);
  assert.equal(clip.sha256, f.reviews.entries[f.key].audioSha256);
  assert.equal(clip.review.textSha256, sha(clip.text));
  assert.equal(clip.review.synthesisTextSha256, sha(clip.synthesisText));
  const automatic = manifest.lines[f.automaticKey];
  assert.equal(automatic.reviewPolicy, automatedPolicy);
  assert.deepEqual(automatic.review, f.reviews.entries[f.automaticKey].review);
  assert.equal(automatic.review.automatedReview, undefined);
  assert.equal(automatic.review.humanApproval, undefined);
  const reference = manifest.references[f.actor];
  assert.equal(reference.reviewPolicy, automatedPolicy);
  assert.deepEqual(reference.review, f.reviews.entries[`reference:${f.actor}`].review);
  assert.deepEqual(reference.audition, { status: 'not-listened', audioSha256: f.takes.references[f.actor].sha256,
    actingReview: 'not-verified', accentReview: 'not-verified' });
  assert.deepEqual(f, before, 'assembly must not alter the original QA or approval ledger');
});

test('mixed evidence counts only the approved clip as listened and the passing automated clip as ASR verified', () => {
  const manifest = assemble(fixture()), clips = Object.values(manifest.lines), references = Object.values(manifest.references);
  assert.deepEqual({
    clips: clips.length,
    listeningReviewedClips: clips.filter(clip => clip.reviewPolicy === 'listening-reviewed' && clip.review.listeningReview === 'approved').length,
    asrVerifiedClips: clips.filter(clip => ['asr', 'asr+listening'].includes(clip.review.transcriptMethod) && clip.review.asr.passed).length,
    referenceAuditions: { listened: references.filter(reference => reference.audition.status === 'listened').length,
      notListened: references.filter(reference => reference.audition.status === 'not-listened').length },
    actingVerifiedClips: clips.filter(clip => clip.review.actingReview !== 'not-verified').length,
    accentVerifiedClips: clips.filter(clip => clip.review.accentReview !== 'not-verified').length,
  }, { clips: 2, listeningReviewedClips: 1, asrVerifiedClips: 1, referenceAuditions: { listened: 0, notListened: 1 },
    actingVerifiedClips: 0, accentVerifiedClips: 0 });
});

test('any clip overlays keep the global policy mixed even when every clip has an approval', () => {
  const f = fixture();
  f.listeningReviews.entries[f.automaticKey] = listeningEntry(f, f.automaticKey);
  const manifest = assemble(f);
  assert.equal(manifest.reviewPolicy, 'mixed-reviewed');
  assert(Object.values(manifest.lines).every(clip => clip.reviewPolicy === 'listening-reviewed'));
  assert.equal(manifest.references[f.actor].reviewPolicy, automatedPolicy);
  assert.equal(manifest.references[f.actor].audition.status, 'not-listened');
});

test('omitting the new argument or passing null preserves the existing automated-only path', () => {
  const f = fixture({ humanApproved: false }), before = structuredClone(f);
  const implicit = assembleVoiceManifest(f.catalog, f.cast, f.takes, f.reviews, f.hashes);
  assert.deepEqual(assemble(f), implicit);
  assert.equal(implicit.reviewPolicy, automatedPolicy);
  for (const [key, clip] of Object.entries(implicit.lines)) {
    assert.deepEqual(clip.review, f.reviews.entries[key].review);
    assert.equal(clip.review.listeningReview, 'not-listened');
    assert.equal(clip.review.reviewerType, 'tool');
    assert.equal(clip.review.humanApproval, undefined);
  }
  assert.equal(implicit.references[f.actor].audition.status, 'not-listened');
  assert.deepEqual(f, before);
});

test('a failed automated clip cannot borrow a neighboring approval or ship without its own overlay', () => {
  for (const listeningReviews of [null, { version: 1, entries: {} }]) {
    const f = fixture(); f.listeningReviews = listeningReviews;
    assert.throws(() => assemble(f));
  }
  const f = fixture();
  f.listeningReviews.entries = { [f.automaticKey]: listeningEntry(f, f.automaticKey) };
  assert.throws(() => assemble(f));
});

test('rejects unknown overlay keys, including actor references and stale dialogue identities', () => {
  for (const key of ['unknown-clip', 'reference:christian', voiceTextKey('Christian', 'Stale dialogue.')]) {
    const f = fixture(); f.listeningReviews.entries[key] = structuredClone(f.listeningReviews.entries[f.key]);
    assert.throws(() => assemble(f), `overlay key: ${key}`);
  }
});

test('rejects missing or stale raw, reference and encoded hashes on overlays', () => {
  for (const field of ['rawSha256', 'referenceSha256', 'audioSha256']) {
    for (const value of [undefined, sha(`stale ${field}`)]) {
      const f = fixture(); f.listeningReviews.entries[f.key][field] = value;
      assert.throws(() => assemble(f), `overlay ${field}: ${value}`);
    }
  }
});

test('human approval cannot bypass original take, reference, audio or exact-text bindings', () => {
  const changes = [
    ['raw take', f => { f.takes.lines[f.key].sha256 = sha('different raw take'); }],
    ['QA raw take', f => { f.reviews.entries[f.key].rawSha256 = sha('different QA raw take'); }],
    ['actor reference', f => { f.takes.lines[f.key].referenceSha256 = sha('different reference'); }],
    ['encoded audio', f => { f.reviews.entries[f.key].audioSha256 = sha('different encoded audio'); }],
    ...['actor', 'text', 'synthesisText', 'textSha256'].map(field => [field, f => { f.takes.lines[f.key][field] = 'stale'; }]),
    ...['audioSha256', 'textSha256', 'synthesisTextSha256'].map(field => [field, f => { humanReview(f)[field] = sha(`stale ${field}`); }]),
    ['ASR audio', f => { humanReview(f).asr.audioSha256 = sha('different ASR audio'); }],
    ['ASR expected text', f => { humanReview(f).asr.expectedTextSha256 = sha('different ASR text'); }],
  ];
  for (const [label, change] of changes) {
    const f = fixture(); change(f);
    assert.throws(() => assemble(f), label);
  }
});

test('rejects altered ASR transcripts, pass flags, diagnostics and signal measurements', () => {
  const changes = [
    ['ASR transcript', review => { review.asr.transcript = 'Keep the loathe-en light close.'; }],
    ['ASR pass flag', review => { review.asr.passed = true; }],
    ['ASR diagnostics', review => { review.asr.diagnostics.wordErrorRate = 0; }],
    ['ASR parameters', review => { review.asr.parameters.beam_size = 1; }],
    ['signal measurements', review => { review.signal.rms = 0.2; }],
  ];
  for (const [label, change] of changes) {
    const f = fixture(); change(humanReview(f));
    assert.throws(() => assemble(f), label);
  }
});

test('requires a complete unchanged copy of the original automated review', () => {
  const changes = [
    ['missing original', review => { delete review.automatedReview; }],
    ['rewritten acceptance', review => { review.automatedReview.acceptedForRelease = true; }],
    ['rewritten status', review => { review.automatedReview.transcriptReview = 'verified'; }],
    ['rewritten reviewer', review => { review.automatedReview.reviewedBy = 'different fixture tool'; }],
    ['rewritten timestamp', review => { review.automatedReview.reviewedAt = reviewedAt; }],
    ['rewritten ASR', review => { review.automatedReview.asr.passed = true; }],
    ['rewritten signal', review => { review.automatedReview.signal.duration = 3; }],
    ['missing field', review => { delete review.automatedReview.listeningMethod; }],
  ];
  for (const [label, change] of changes) {
    const f = fixture(); change(humanReview(f));
    assert.throws(() => assemble(f), label);
  }
  const f = fixture(); f.reviews.entries[f.key].review.reviewedAt = reviewedAt;
  assert.throws(() => assemble(f), 'an approval snapshot cannot be replayed against a changed original review');
});

test('preserving evidence does not allow human approval to override a failed or absent signal check', () => {
  for (const failed of [false, undefined]) {
    const f = fixture();
    if (failed === undefined) delete f.reviews.entries[f.key].review.signal;
    else f.reviews.entries[f.key].review.signal.passed = failed;
    f.listeningReviews.entries[f.key] = listeningEntry(f, f.key);
    assert.throws(() => assemble(f), 'original and overlay both carry the failing/missing signal');
  }
});

test('requires human transcript/listening evidence without inventing acting or accent verification', () => {
  const invalid = {
    acceptedForRelease: false, transcriptReview: 'failed', transcriptMethod: 'asr',
    listeningReview: 'not-listened', listeningMethod: 'none', reviewerType: 'agent',
    reviewedBy: '', reviewedAt: 'not-an-ISO-date', actingReview: 'acceptable', accentReview: 'acceptable',
    asr: undefined, signal: undefined,
  };
  for (const [field, value] of Object.entries(invalid)) {
    const f = fixture(); humanReview(f)[field] = value;
    assert.throws(() => assemble(f), `invalid human evidence: ${field}`);
  }
});

test('requires the originating chat approval and its complete provenance', () => {
  const f = fixture(); delete humanReview(f).humanApproval;
  assert.throws(() => assemble(f), 'absent user approval');
  const invalid = { kind: 'automated', threadId: '', statement: '', recordedAt: 'not-an-ISO-date',
    scope: 'acting-and-accent', reviewPageSha256: 'not-a-sha256' };
  for (const [field, value] of Object.entries(invalid)) {
    for (const missing of [true, false]) {
      const f = fixture(), approval = humanReview(f).humanApproval;
      if (missing) delete approval[field];
      else approval[field] = value;
      assert.throws(() => assemble(f), `${missing ? 'missing' : 'invalid'} approval ${field}`);
    }
  }
});
