import importlib.util
from pathlib import Path
from types import SimpleNamespace
import sys
import tempfile
import unittest
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location('voice_review', Path(__file__).resolve().parents[1] / 'scripts/voice-review.py')
review = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(review)


class SpeechReviewTests(unittest.TestCase):
    def test_encoding_reuses_hash_bound_clip_without_claiming_word_review(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            raw, encoded = root / 'take.wav', root / 'take.ogg'
            raw.write_bytes(b'raw fixture'); encoded.write_bytes(b'encoded fixture')
            take = {'path': str(raw), 'sha256': review.batch.sha(raw)}
            spoken = 'Hello there'
            saved = {'rawSha256': take['sha256'], 'audioSha256': review.batch.sha(encoded),
                     'synthesisTextSha256': review.batch.hashlib.sha256(spoken.encode()).hexdigest(),
                     'policy': review.ENCODING_POLICY}
            records = {'version': 1, 'entries': {'key': saved}}
            with patch.object(review.subprocess, 'run') as transcode, patch.object(review, 'inspect_signal', return_value={'passed': True}):
                _, actual_hash, _ = review.prepare_audio(SimpleNamespace(root=root, ffmpeg='fixture'), 'key', take, spoken, encoded, records, {})
            transcode.assert_not_called()
            self.assertEqual(actual_hash, review.batch.sha(encoded))
            self.assertFalse(records['entries']['key']['acceptedForRelease'])
            self.assertEqual(records['entries']['key']['transcriptReview'], 'pending')

    def test_already_reviewed_clip_is_not_reencoded_or_invalidated(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            raw, encoded = root / 'take.wav', root / 'take.ogg'
            raw.write_bytes(b'raw fixture'); encoded.write_bytes(b'reviewed encoded fixture')
            take = {'path': str(raw), 'sha256': review.batch.sha(raw)}
            spoken = 'Hello there'
            approvals = {'entries': {'key': {'rawSha256': take['sha256'], 'audioSha256': review.batch.sha(encoded),
                         'review': {'synthesisTextSha256': review.batch.hashlib.sha256(spoken.encode()).hexdigest(), 'acceptedForRelease': True}}}}
            with patch.object(review.subprocess, 'run') as transcode, patch.object(review, 'inspect_signal', return_value={'passed': True}):
                review.prepare_audio(SimpleNamespace(root=root, ffmpeg='fixture'), 'key', take, spoken, encoded, {'entries': {}}, approvals)
            transcode.assert_not_called()
            self.assertEqual(encoded.read_bytes(), b'reviewed encoded fixture')

    def test_encode_only_does_not_load_recognizer_or_lower_asr_floor(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder); (root / 'takes.json').write_text('{}')
            with patch.object(sys, 'argv', ['voice-review.py', '--root', folder, '--encode-only']), patch.object(review.batch, 'read_json', side_effect=[{'revision': review.batch.REVISION}, {}, {}]), patch.object(review, 'build_jobs', return_value=[]), patch.object(review.batch, 'HeavyJobLock'), patch.object(review.batch, 'free_ram_mb', return_value=2048), patch.object(review, 'encode_jobs') as encode, patch.object(review, 'review_jobs') as asr:
                review.main()
                encode.assert_called_once(); asr.assert_not_called()
            with patch.object(sys, 'argv', ['voice-review.py', '--root', folder, '--run']), patch.object(review.batch, 'read_json', side_effect=[{'revision': review.batch.REVISION}, {}, {}]), patch.object(review, 'build_jobs', return_value=[]), patch.object(review.batch, 'HeavyJobLock'), patch.object(review.batch, 'free_ram_mb', return_value=2048), patch.object(review, 'review_jobs') as asr:
                with self.assertRaisesRegex(RuntimeError, '3072 MB'):
                    review.main()
                asr.assert_not_called()

    def test_exact_and_author_pronunciation_normalization(self):
        self.assertEqual(review.diagnostics("The Lothen’s light.", "the loathe-en's light"),
                         dict(referenceWords=3, recognizedWords=3, editDistance=0, wordErrorRate=0))

    def test_missing_and_added_words_are_errors(self):
        self.assertEqual(review.diagnostics('The way is clear', 'The way clear')['editDistance'], 1)
        self.assertEqual(review.diagnostics('The way is clear', 'The way is not clear')['wordErrorRate'], .25)

    def test_empty_or_runaway_transcript_rejected(self):
        for expected, actual in [('word', ''), ('', 'word'), ('word', 'word ' * 1001)]:
            with self.assertRaises(ValueError):
                review.diagnostics(expected, actual)

    def test_does_not_turn_signal_success_into_transcript_success(self):
        result = review.make_review('a' * 64, 'Follow the road', 'Follow the road', 'Different speech entirely',
                                    'fixture', {'passed': True})
        self.assertFalse(result['acceptedForRelease'])
        self.assertEqual(result['asr']['transcript'], 'Different speech entirely')
        self.assertEqual(result['listeningReview'], 'not-listened')
        self.assertEqual(result['actingReview'], 'not-verified')

    def test_success_records_actual_text_and_no_fake_listening(self):
        result = review.make_review('a' * 64, 'Follow the road.', 'Follow the road.', 'follow the road',
                                    'fixture', {'passed': True})
        self.assertTrue(result['acceptedForRelease'])
        self.assertEqual(result['asr']['transcript'], 'follow the road')
        self.assertIsNone(result['asr']['parameters']['initial_prompt'])
        self.assertEqual(result['reviewerType'], 'tool')
        self.assertEqual(result['listeningMethod'], 'none')

    def test_stale_directions_and_files_fail_before_asr(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            reference = root / 'ref.wav'
            reference.write_bytes(b'unit fixture, not recorded speech')
            cast = {'actors': {'christian': {'direction': 'authored voice'}}, 'referenceText': 'Reference line'}
            ledger = {'references': {'christian': {'path': str(reference), 'sha256': review.batch.sha(reference),
                       'direction': 'authored voice', 'text': 'Reference line'}}, 'lines': {}}
            self.assertEqual(len(review.build_jobs(root, ledger, cast, {'lines': []})), 1)
            cast['actors']['christian']['direction'] = 'changed voice'
            with self.assertRaisesRegex(ValueError, 'Stale actor direction'):
                review.build_jobs(root, ledger, cast, {'lines': []})
            cast['actors']['christian']['direction'] = 'authored voice'
            reference.write_bytes(b'changed')
            with self.assertRaisesRegex(ValueError, 'integrity'):
                review.build_jobs(root, ledger, cast, {'lines': []})

    def test_take_must_match_actor_reference_and_source_text(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            ref, take = root / 'ref.wav', root / 'take.wav'
            ref.write_bytes(b'unit reference'); take.write_bytes(b'unit take')
            cast = {'actors': {'christian': {'direction': 'voice'}}, 'referenceText': 'Reference'}
            line = {'key': 'key', 'actor': 'christian', 'text': 'Hello', 'synthesisText': 'Hello',
                    'textSha256': review.batch.hashlib.sha256(b'Hello').hexdigest()}
            ledger = {'references': {'christian': {'path': str(ref), 'sha256': review.batch.sha(ref),
                      'direction': 'voice', 'text': 'Reference'}},
                      'lines': {'key': {**line, 'path': str(take), 'sha256': review.batch.sha(take),
                                        'referenceSha256': review.batch.sha(ref)}}}
            self.assertEqual(len(review.build_jobs(root, ledger, cast, {'lines': [line]})), 2)
            ledger['lines']['key']['text'] = 'Other dialogue'
            with self.assertRaisesRegex(ValueError, 'Stale or unknown'):
                review.build_jobs(root, ledger, cast, {'lines': [line]})
            ledger['lines']['key']['text'] = line['text']
            ledger['lines']['key']['referenceSha256'] = 'b' * 64
            with self.assertRaisesRegex(ValueError, 'Stale actor reference'):
                review.build_jobs(root, ledger, cast, {'lines': [line]})


if __name__ == '__main__':
    unittest.main()
