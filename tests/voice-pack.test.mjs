import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { assembleVoiceManifest } from '../scripts/voice-pack.mjs';
import { voiceTextKey } from '../src/game/voice-catalog.ts';
import { voiceTranscriptDiagnostics } from '../scripts/voice-assets-check.mjs';

const sha = value => createHash('sha256').update(value).digest('hex');
function fixture() {
  const model = { engine: 'VoiceStudio VoxCPM2 sidecar', model: 'openbmb/VoxCPM2',
    revision: '32279effe8c19989596f05d353d1447f51d9e915', license: 'Apache-2.0' };
  const actor = 'christian', text = 'Follow the road.', key = voiceTextKey(actor, text);
  const referenceText = 'Unit reference fixture.', referenceHash = sha('unit reference, not speech'), rawHash = sha('unit raw, not speech'), audioHash = sha('unit encoded, not speech');
  const cast = { version: 1, ...model, referenceText, actors: { [actor]: { direction: 'unit direction' } } };
  const line = { id: key, key, speaker: 'Christian', actor, text, synthesisText: text, textSha256: sha(text) };
  const catalog = { version: 1, actors: [{ id: actor }], lines: [line] };
  const reference = { referenceId: 'unit-christian', sha256: referenceHash, text: referenceText,
    direction: 'unit direction', noRealPersonReference: true, noOmniVoiceReference: true };
  const take = { ...line, sha256: rawHash, referenceSha256: referenceHash, generatedAt: '2026-10-15T00:00:00Z' };
  const takes = { ...model, seedApplied: false, references: { [actor]: reference }, lines: { [key]: take } };
  const review = (hash, words) => ({ acceptedForRelease: true, transcriptReview: 'verified', listeningReview: 'not-listened',
    transcriptMethod: 'asr', listeningMethod: 'none', reviewerType: 'tool', reviewedBy: 'unit independent ASR fixture',
    reviewedAt: '2026-10-15T00:00:00Z', audioSha256: hash, textSha256: sha(words), synthesisTextSha256: sha(words),
    actingReview: 'not-verified', accentReview: 'not-verified', signal: { duration: 2, passed: true },
    asr: { tool: 'independent fixture', version: 'unit', model: 'unit ASR', revision: 'unit revision', language: 'en',
      parameters: { beam_size: 5 }, audioSha256: hash, expectedTextSha256: sha(words), transcript: words,
      passed: true, normalization: 'bbc-asr-words-v1', diagnostics: voiceTranscriptDiagnostics(words, words) } });
  const reviews = { reviewPolicy: 'automated-transcript-and-signal',
    asrPolicy: { normalization: 'bbc-asr-words-v1', maxWordErrorRate: 0.2 }, entries: {
      [`reference:${actor}`]: { rawSha256: referenceHash, audioSha256: referenceHash, review: review(referenceHash, referenceText) },
      [key]: { rawSha256: rawHash, audioSha256: audioHash, review: review(audioHash, text) },
    } };
  return { catalog, cast, takes, reviews, hashes: { catalogSha256: sha('unit catalog'), castSha256: sha('unit cast') }, key };
}
const assemble = f => assembleVoiceManifest(f.catalog, f.cast, f.takes, f.reviews, f.hashes);

test('assembles complete evidence without inventing an audition', () => {
  const f = fixture(), manifest = assemble(f);
  assert.equal(manifest.lines[f.key].sha256, f.reviews.entries[f.key].audioSha256);
  assert.equal(manifest.references.christian.audition.status, 'not-listened');
  assert.equal(manifest.lines[f.key].review.listeningReview, 'not-listened');
});
test('missing, stale and rejected takes cannot be packed', () => {
  for (const change of [
    f => { delete f.takes.lines[f.key]; },
    f => { delete f.reviews.entries[f.key]; },
    f => { f.takes.lines[f.key].text = 'Changed dialogue'; },
    f => { f.takes.lines[f.key].referenceSha256 = sha('wrong actor'); },
    f => { f.reviews.entries[f.key].rawSha256 = sha('wrong take'); },
    f => { f.reviews.entries[f.key].review.acceptedForRelease = false; },
    f => { f.reviews.entries[f.key].review.listeningReview = 'approved'; },
  ]) { const f = fixture(); change(f); assert.throws(() => assemble(f)); }
});
test('stale or missing fixed actor references cannot be packed', () => {
  for (const change of [
    f => { delete f.reviews.entries['reference:christian']; },
    f => { f.takes.references.christian.direction = 'different actor'; },
    f => { f.takes.references.christian.text = 'different reference text'; },
    f => { f.takes.references.christian.noOmniVoiceReference = false; },
    f => { f.reviews.entries['reference:christian'].audioSha256 = sha('wrong file'); },
  ]) { const f = fixture(); change(f); assert.throws(() => assemble(f)); }
});
