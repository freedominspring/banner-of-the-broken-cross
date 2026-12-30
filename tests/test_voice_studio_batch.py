"""Small stdlib production-harness checks: never import torch or start TTS."""
import array
import importlib.util
import math
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import MagicMock, patch

spec = importlib.util.spec_from_file_location("voice_batch", Path(__file__).resolve().parents[1] / "scripts/voice-studio-batch.py")
batch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(batch)


class BatchSafetyTests(unittest.TestCase):
    def test_exact_key_retake_preserves_source_and_normal_guarded_dispatch(self):
        line = batch.read_json(batch.ASSETS / "catalog.json")["lines"][0]
        arguments = ["voice-studio-batch.py", "--generate", "--key", line["key"],
                     "--actor", line["actor"], "--retry-rejected", "--limit", "1", "--stream-audio"]
        with patch.object(sys, "argv", arguments), patch.object(batch, "free_ram_mb", return_value=8192), patch.object(batch, "HeavyJobLock") as lock, patch.object(batch, "generate_batch") as generate:
            batch.main()
        lock.assert_called_once()
        lock.return_value.__enter__.assert_called_once()
        generate.assert_called_once()
        self.assertEqual(generate.call_args.args[2], [line])
        self.assertTrue(generate.call_args.args[0].retry_rejected)
        self.assertTrue(generate.call_args.args[0].stream_audio)
        self.assertEqual(generate.call_args.args[0].limit, 1)

    def test_unknown_recording_key_never_starts_a_worker(self):
        with patch.object(sys, "argv", ["voice-studio-batch.py", "--generate", "--key", "missing-fixture-key"]), patch.object(batch, "HeavyJobLock") as lock, patch.object(batch, "generate_batch") as generate:
            with self.assertRaisesRegex(RuntimeError, "Unknown recording keys"):
                batch.main()
        lock.assert_not_called()
        generate.assert_not_called()

    def test_key_actor_mismatch_does_not_silently_record_a_different_line(self):
        line = batch.read_json(batch.ASSETS / "catalog.json")["lines"][0]
        actor = "natalie" if line["actor"] != "natalie" else "christian"
        with patch.object(sys, "argv", ["voice-studio-batch.py", "--generate", "--key", line["key"], "--actor", actor]), patch.object(batch, "HeavyJobLock") as lock, patch.object(batch, "generate_batch") as generate:
            with self.assertRaisesRegex(RuntimeError, "do not belong"):
                batch.main()
        lock.assert_not_called()
        generate.assert_not_called()

    @unittest.skipUnless(sys.platform == "win32", "Real Windows rename-sharing regression")
    def test_atomic_ledger_save_recovers_from_real_windows_reader_handle(self):
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / "ledger.json"
            target.write_text('{"old": true}', encoding="utf-8")
            api = batch.ctypes.WinDLL("kernel32", use_last_error=True)
            api.CreateFileW.argtypes = [batch.ctypes.c_wchar_p, batch.ctypes.c_ulong,
                batch.ctypes.c_ulong, batch.ctypes.c_void_p, batch.ctypes.c_ulong,
                batch.ctypes.c_ulong, batch.ctypes.c_void_p]
            api.CreateFileW.restype = batch.ctypes.c_void_p
            api.CloseHandle.argtypes = [batch.ctypes.c_void_p]
            api.CloseHandle.restype = batch.ctypes.c_int
            # A genuine read handle allowing reads/writes but not deletion.
            handle = api.CreateFileW(str(target), 0x80000000, 3, None, 3, 0, None)
            self.assertNotIn(handle, (None, batch.ctypes.c_void_p(-1).value))

            def release_reader(delay):
                nonlocal handle
                self.assertEqual(delay, 0.1)
                self.assertEqual(batch.read_json(target), {"old": True})
                self.assertTrue(api.CloseHandle(handle))
                handle = None

            try:
                with patch.object(batch.time, "sleep", side_effect=release_reader) as sleep:
                    batch.save_json(target, {"new": True})
                sleep.assert_called_once_with(0.1)
                self.assertEqual(batch.read_json(target), {"new": True})
            finally:
                if handle is not None:
                    api.CloseHandle(handle)

    def test_atomic_ledger_save_retries_transient_windows_denial_without_changing_payload(self):
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / "ledger.json"
            target.write_text('{"old": true}', encoding="utf-8")
            pending = target.with_suffix(".json.pending")
            original_replace = Path.replace
            attempts = []
            denied = PermissionError("brief Windows reader lock")
            denied.winerror = 5

            def replace(source, destination):
                attempts.append(source.read_bytes())
                self.assertEqual(source, pending)
                self.assertEqual(destination, target)
                self.assertEqual(batch.read_json(target), {"old": True})
                if len(attempts) < 3:
                    raise denied
                return original_replace(source, destination)

            with patch.object(Path, "replace", replace), patch.object(batch.time, "sleep") as sleep:
                batch.save_json(target, {"new": "é"})
            self.assertEqual(batch.read_json(target), {"new": "é"})
            self.assertEqual(len(attempts), 3)
            self.assertEqual(len(set(attempts)), 1)
            self.assertEqual(sleep.call_count, 2)
            self.assertFalse(pending.exists())

    def test_atomic_ledger_save_stops_on_persistent_windows_lock_preserving_both_files(self):
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / "ledger.json"
            target.write_text('{"old": true}', encoding="utf-8")
            denied = PermissionError("persistent Windows lock")
            denied.winerror = 32
            with patch.object(Path, "replace", side_effect=denied) as replace, patch.object(batch.time, "sleep") as sleep:
                with self.assertRaises(PermissionError):
                    batch.save_json(target, {"new": True})
            self.assertEqual(replace.call_count, batch.JSON_REPLACE_ATTEMPTS)
            self.assertEqual(sleep.call_count, batch.JSON_REPLACE_ATTEMPTS - 1)
            self.assertEqual(batch.read_json(target), {"old": True})
            self.assertEqual(batch.read_json(target.with_suffix(".json.pending")), {"new": True})

    def test_atomic_ledger_save_does_not_retry_other_errors(self):
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / "ledger.json"
            target.write_text('{"old": true}', encoding="utf-8")
            for error in (PermissionError("not a Windows sharing error"), OSError("disk error")):
                with patch.object(Path, "replace", side_effect=error) as replace, patch.object(batch.time, "sleep") as sleep:
                    with self.assertRaises(type(error)):
                        batch.save_json(target, {"new": True})
                replace.assert_called_once()
                sleep.assert_not_called()
                self.assertEqual(batch.read_json(target), {"old": True})

    def test_mid_generation_memory_pressure_stops_only_owned_worker(self):
        sidecar = batch.Sidecar.__new__(batch.Sidecar)
        sidecar.process = MagicMock()
        sidecar.receive = MagicMock()
        with patch.object(batch, 'free_ram_mb', return_value=400):
            with self.assertRaisesRegex(RuntimeError, 'below 512 MB'):
                sidecar.generate('Unit test text')
        sidecar.process.terminate.assert_called_once()
        sidecar.receive.assert_not_called()

    def test_generation_receives_in_bounded_memory_check_intervals(self):
        sidecar = batch.Sidecar.__new__(batch.Sidecar)
        sidecar.process = MagicMock()
        sidecar.receive = MagicMock(return_value={'op': 'audio', 'sample_rate': 48000,
                                    'audio_pcm_b64': batch.base64.b64encode(b'unit').decode()})
        with patch.object(batch, 'free_ram_mb', return_value=4096):
            self.assertEqual(sidecar.generate('Unit test text'), b'unit')
        self.assertLessEqual(sidecar.receive.call_args.args[0], 5)
        sidecar.process.terminate.assert_not_called()

    def make_sidecar_fixture(self, folder):
        root = Path(folder)
        (root / "prepared.json").write_text('{"revision":"' + batch.REVISION + '","license":"Apache-2.0","sidecarSha256":"fixture","files":[],"python":"fixture-python"}', encoding="utf-8")
        return root

    def test_worker_startup_timeout_does_not_leave_child_running(self):
        with tempfile.TemporaryDirectory() as folder:
            root = self.make_sidecar_fixture(folder)
            process = MagicMock()
            process.poll.return_value = None
            process.wait.side_effect = [batch.subprocess.TimeoutExpired("owned-worker", 15), None]
            with patch.object(batch, "sha", return_value="fixture"), patch.object(batch.subprocess, "Popen", return_value=process), patch.object(batch.threading, "Thread"), patch.object(batch.Sidecar, "receive", side_effect=TimeoutError("startup timeout")):
                with self.assertRaisesRegex(TimeoutError, "startup timeout"):
                    batch.Sidecar(root, root)
            process.terminate.assert_called_once()
            process.stdin.close.assert_called_once()
            process.stdout.close.assert_called_once()
            # On Windows this also verifies that the owned log handle was closed.
            (root / "logs/synthesis-sidecar.log").unlink()

    def test_launch_failure_closes_log(self):
        with tempfile.TemporaryDirectory() as folder:
            root = self.make_sidecar_fixture(folder)
            with patch.object(batch, "sha", return_value="fixture"), patch.object(batch.subprocess, "Popen", side_effect=OSError("launch failed")):
                with self.assertRaisesRegex(OSError, "launch failed"):
                    batch.Sidecar(root, root)
            (root / "logs/synthesis-sidecar.log").unlink()

    def test_worker_uses_isolated_gpu_adapter_and_records_its_hash(self):
        with tempfile.TemporaryDirectory() as folder:
            root = self.make_sidecar_fixture(folder)
            process = MagicMock()
            process.poll.return_value = 0
            with patch.object(batch, "sha", return_value="fixture"), patch.object(batch.subprocess, "Popen", return_value=process) as launch, patch.object(batch.threading, "Thread"), patch.object(batch.Sidecar, "receive", return_value={"op": "ready"}):
                sidecar = batch.Sidecar(root, root)
                self.assertEqual(launch.call_args.args[0][1:], [str(batch.REPO / "scripts/voice-studio-low-memory.py"), "--sidecar", str(root / "backend/engines/voxcpm2_subprocess/main.py")])
                self.assertEqual(sidecar.loader["id"], batch.LOADER_ID)
                self.assertEqual(sidecar.loader["sha256"], "fixture")
                self.assertFalse(sidecar.loader["checkpointModified"])
                sidecar.close()

    def test_shutdown_kills_only_owned_worker_if_terminate_times_out(self):
        sidecar = batch.Sidecar.__new__(batch.Sidecar)
        sidecar.log = MagicMock()
        sidecar.process = MagicMock()
        sidecar.process.poll.return_value = None
        sidecar.process.wait.side_effect = [batch.subprocess.TimeoutExpired("owned-worker", 15), batch.subprocess.TimeoutExpired("owned-worker", 10), None]
        sidecar.close()
        sidecar.process.terminate.assert_called_once()
        sidecar.process.kill.assert_called_once()
        sidecar.log.close.assert_called_once()

    def test_allocator_policy_is_child_only_and_has_exact_provenance(self):
        with tempfile.TemporaryDirectory() as folder:
            root = self.make_sidecar_fixture(folder)
            process = MagicMock()
            process.poll.return_value = 0
            parent = {"PYTORCH_ALLOC_CONF": "parent-policy",
                      "PYTORCH_CUDA_ALLOC_CONF": "parent-alias",
                      "PYTORCH_NO_CUDA_MEMORY_CACHING": "1"}
            with patch.dict(batch.os.environ, parent), patch.object(batch, "sha", return_value="fixture"), patch.object(batch.subprocess, "Popen", return_value=process) as launch, patch.object(batch.threading, "Thread"), patch.object(batch.Sidecar, "receive", return_value={"op": "ready"}):
                sidecar = batch.Sidecar(root, root)
                env = launch.call_args.kwargs["env"]
                self.assertEqual(env["PYTORCH_ALLOC_CONF"], batch.CUDA_ALLOCATOR)
                self.assertNotIn("PYTORCH_CUDA_ALLOC_CONF", env)
                self.assertEqual(env["PYTORCH_NO_CUDA_MEMORY_CACHING"], "0")
                self.assertEqual(sidecar.runtime["cudaAllocator"], batch.CUDA_ALLOCATOR)
                self.assertEqual(sidecar.runtime["batchHarnessSha256"], "fixture")
                for key, value in parent.items():
                    self.assertEqual(batch.os.environ[key], value)
                sidecar.close()

    def test_optional_native_streaming_records_wrapper_without_relabelling_weight_loader(self):
        with tempfile.TemporaryDirectory() as folder:
            root = self.make_sidecar_fixture(folder)
            process = MagicMock()
            process.poll.return_value = 0
            with patch.object(batch, "sha", return_value="fixture"), patch.object(batch.subprocess, "Popen", return_value=process) as launch, patch.object(batch.threading, "Thread"), patch.object(batch.Sidecar, "receive", return_value={"op": "ready"}):
                sidecar = batch.Sidecar(root, root, stream_audio=True)
                command = launch.call_args.args[0]
                self.assertEqual(command[1], str(batch.REPO / "scripts/voice-studio-streaming.py"))
                self.assertEqual(command[2:4], ["--adapter", str(batch.REPO / "scripts/voice-studio-low-memory.py")])
                self.assertEqual(sidecar.loader["id"], batch.LOADER_ID)
                self.assertEqual(sidecar.runtime["streamingAdapterId"], "voxcpm2-native-streaming-v1")
                self.assertEqual(sidecar.runtime["streamingAdapterSha256"], "fixture")
                self.assertTrue(sidecar.runtime["nativeStreamDecode"])
                sidecar.close()

    def test_new_runtime_metadata_never_relabels_reused_takes(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            reference_path, old_path = root / "ref.wav", root / "old.wav"
            reference_path.write_bytes(b"reference-fixture")
            old_path.write_bytes(b"old-fixture")
            reference = {"path": str(reference_path), "sha256": batch.sha(reference_path),
                         "text": "Reference text.", "direction": "Original actor"}
            old_line = {"key": "old", "actor": "christian", "text": "Hello.",
                        "synthesisText": "Hello.", "textSha256": "source-fixture"}
            old_take = {**old_line, "path": str(old_path), "sha256": batch.sha(old_path),
                        "referenceSha256": reference["sha256"]}
            batch.save_json(root / "takes.json", {"revision": batch.REVISION,
                            "references": {"christian": reference}, "lines": {"old": old_take}})
            sidecar = MagicMock()
            sidecar.loader = {"id": batch.LOADER_ID}
            sidecar.runtime = {"cudaAllocator": batch.CUDA_ALLOCATOR, "batchHarnessSha256": "new-harness"}
            sidecar.generate.return_value = array.array("h", (round(10000 * math.sin(i * .05)) for i in range(24000))).tobytes()
            args = batch.argparse.Namespace(root=root, studio=root, retry_rejected=False, limit=1)
            cast = {"referenceText": reference["text"], "actors": {"christian": {"direction": reference["direction"]}}}
            with patch.object(batch, "Sidecar", return_value=sidecar), patch.object(batch, "free_ram_mb", return_value=8192):
                batch.generate_batch(args, cast, [old_line, {**old_line, "key": "new"}])
            saved = batch.read_json(root / "takes.json")
            self.assertEqual(saved["lines"]["old"], old_take)
            self.assertNotIn("generationRuntime", saved["references"]["christian"])
            self.assertEqual(saved["lines"]["new"]["generationRuntime"], sidecar.runtime)
            sidecar.generate.assert_called_once()
            sidecar.close.assert_called_once()

    def test_low_memory_never_starts_engine(self):
        with patch.object(sys, "argv", ["voice-studio-batch.py", "--generate"]), patch.object(batch, "free_ram_mb", return_value=128), patch.object(batch, "Sidecar") as sidecar:
            with self.assertRaisesRegex(RuntimeError, "No model was loaded"):
                batch.main()
            sidecar.assert_not_called()

    def test_cast_covers_every_catalogue_role(self):
        cast = batch.read_json(batch.ASSETS / "cast.json")
        catalog = batch.read_json(batch.ASSETS / "catalog.json")
        self.assertFalse({line["actor"] for line in catalog["lines"]} - set(cast["actors"]))
        self.assertFalse(cast["seedAppliedBySidecar"])
        self.assertEqual(cast["revision"], batch.REVISION)

    def test_other_heavy_job_prevents_model_start(self):
        with patch.object(sys, "argv", ["voice-studio-batch.py", "--generate"]), patch.object(batch, "free_ram_mb", return_value=8192), patch.object(batch, "HeavyJobLock", side_effect=RuntimeError("Another Banner heavyweight job")), patch.object(batch, "Sidecar") as sidecar:
            with self.assertRaisesRegex(RuntimeError, "Another Banner heavyweight job"):
                batch.main()
            sidecar.assert_not_called()

    def test_memory_is_rechecked_after_acquiring_lock(self):
        with patch.object(sys, "argv", ["voice-studio-batch.py", "--generate"]), patch.object(batch, "free_ram_mb", side_effect=[8192,8192,128]), patch.object(batch, "HeavyJobLock") as lock, patch.object(batch, "Sidecar") as sidecar:
            with self.assertRaisesRegex(RuntimeError, "No model was loaded"):
                batch.main()
            sidecar.assert_not_called()
            lock.return_value.__exit__.assert_called_once()

    def test_silent_and_empty_takes_are_not_accepted(self):
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / "voice.wav"
            for pcm in (b"", b"\0\0" * 48000):
                with self.assertRaises(RuntimeError):
                    batch.write_checked_wav(target, pcm, "Hello.")
                self.assertFalse(target.exists())

    def test_resume_requires_matching_source_reference_and_raw_bytes(self):
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / "take.wav"
            target.write_bytes(b"fixture")
            line = {"actor": "christian", "text": "Hello", "synthesisText": "Hello", "textSha256": "source"}
            reference = {"sha256": "reference"}
            take = {**line, "path": str(target), "sha256": batch.sha(target), "referenceSha256": "reference"}
            self.assertTrue(batch.reusable_take(take, line, reference))
            self.assertFalse(batch.reusable_take(take, {**line, "text": "Changed"}, reference))
            self.assertFalse(batch.reusable_take(take, line, {"sha256": "other-reference"}))
            target.write_bytes(b"changed")
            self.assertFalse(batch.reusable_take(take, line, reference))

    def test_retry_only_matches_rejected_actual_take_hashes(self):
        report = {"entries": {"key": {"rawSha256": "old", "review": {"acceptedForRelease": False}}}}
        self.assertTrue(batch.rejected_review(report, "key", {"sha256": "old"}))
        self.assertFalse(batch.rejected_review(report, "key", {"sha256": "replacement"}))
        report["entries"]["key"]["review"]["acceptedForRelease"] = True
        self.assertFalse(batch.rejected_review(report, "key", {"sha256": "old"}))

    def test_signal_check_does_not_claim_listening_or_transcript_review(self):
        with tempfile.TemporaryDirectory() as folder:
            pcm = array.array("h", (round(10000 * math.sin(i * .05)) for i in range(24000))).tobytes()
            info = batch.write_checked_wav(Path(folder) / "voice.wav", pcm, "Hello.")
            self.assertTrue(info["signalPassed"])
            self.assertFalse(info["acceptedForRelease"])
            self.assertEqual(info["transcriptReview"], "pending")
            self.assertEqual(info["listeningReview"], "pending")
            self.assertEqual(info["sampleRate"], 48000)
            self.assertEqual(info["sha256"], batch.sha(info["path"]))

    def test_clipped_take_rejected(self):
        with tempfile.TemporaryDirectory() as folder:
            with self.assertRaisesRegex(RuntimeError, "clipped"):
                batch.write_checked_wav(Path(folder) / "voice.wav", array.array("h", [32767] * 24000).tobytes(), "Hello.")


if __name__ == "__main__":
    unittest.main()
