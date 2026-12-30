"""Coordinator safety checks; no real processes, models, or production writes."""
import argparse
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import MagicMock, patch

spec = importlib.util.spec_from_file_location("voice_run", Path(__file__).resolve().parents[1] / "scripts/voice-production-run.py")
runner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runner)


class SequentialProductionTests(unittest.TestCase):
    def args(self, root, max_batches=32):
        return argparse.Namespace(root=Path(root), studio=Path(root), batch_size=16,
                                  max_batches=max_batches, retry_rejected=True)

    def test_sequential_batches_require_real_pending_progress(self):
        with tempfile.TemporaryDirectory() as root:
            with patch.object(runner.batch, "HeavyJobLock"), patch.object(runner.batch, "free_ram_mb", return_value=8192), patch.object(runner, "pending_keys", side_effect=[["a", "b"], ["b"], []]), patch.object(runner, "run_child", return_value=0) as launch:
                runner.run_batches(self.args(root))
            state = runner.batch.read_json(Path(root) / "production-run.json")
            self.assertEqual(launch.call_count, 2)
            self.assertEqual(state["stage"], "candidate-generation-finished")
            self.assertEqual(state["completedBatches"], 2)
            self.assertTrue(state["nothingPublishedOrInstalled"])

    def test_memory_is_checked_before_each_child(self):
        with tempfile.TemporaryDirectory() as root:
            with patch.object(runner.batch, "HeavyJobLock"), patch.object(runner.batch, "free_ram_mb", side_effect=[8192, 1024]), patch.object(runner, "pending_keys", side_effect=[["a", "b"], ["b"]]), patch.object(runner, "run_child", return_value=0) as launch:
                with self.assertRaisesRegex(RuntimeError, "No next child started"):
                    runner.run_batches(self.args(root))
            self.assertEqual(launch.call_count, 1)
            self.assertEqual(runner.batch.read_json(Path(root) / "production-run.json")["stage"], "held-memory")

    def test_failed_child_is_never_automatically_retried(self):
        with tempfile.TemporaryDirectory() as root:
            with patch.object(runner.batch, "HeavyJobLock"), patch.object(runner.batch, "free_ram_mb", return_value=8192), patch.object(runner, "pending_keys", return_value=["a"]), patch.object(runner, "run_child", return_value=1) as launch:
                with self.assertRaisesRegex(RuntimeError, "No automatic retry"):
                    runner.run_batches(self.args(root))
            launch.assert_called_once()
            self.assertEqual(runner.batch.read_json(Path(root) / "production-run.json")["stage"], "child-failed")

    def test_no_progress_stops_instead_of_spinning(self):
        with tempfile.TemporaryDirectory() as root:
            with patch.object(runner.batch, "HeavyJobLock"), patch.object(runner.batch, "free_ram_mb", return_value=8192), patch.object(runner, "pending_keys", return_value=["a"]), patch.object(runner, "run_child", return_value=0) as launch:
                with self.assertRaisesRegex(RuntimeError, "no verified candidate progress"):
                    runner.run_batches(self.args(root))
            launch.assert_called_once()

    def test_finite_maximum_stops_with_remaining_work_truthfully(self):
        with tempfile.TemporaryDirectory() as root:
            with patch.object(runner.batch, "HeavyJobLock"), patch.object(runner.batch, "free_ram_mb", return_value=8192), patch.object(runner, "pending_keys", side_effect=[["a", "b"], ["b"]]), patch.object(runner, "run_child", return_value=0):
                runner.run_batches(self.args(root, max_batches=1))
            state = runner.batch.read_json(Path(root) / "production-run.json")
            self.assertEqual(state["stage"], "batch-limit-reached")
            self.assertEqual(state["remainingCandidateWork"], 1)

    def test_duplicate_coordinator_never_launches_child(self):
        with tempfile.TemporaryDirectory() as root:
            with patch.object(runner.batch, "HeavyJobLock", side_effect=RuntimeError("already running")), patch.object(runner, "run_child") as launch:
                with self.assertRaisesRegex(RuntimeError, "already running"):
                    runner.run_batches(self.args(root))
            launch.assert_not_called()

    def test_actual_pending_scan_checks_reference_source_bytes_and_review_hash(self):
        with tempfile.TemporaryDirectory() as root:
            root = Path(root)
            assets = root / "assets"
            reference_path, take_path = root / "ref.wav", root / "take.wav"
            reference_path.write_bytes(b"reference-fixture")
            take_path.write_bytes(b"take-fixture")
            reference = {"path": str(reference_path), "sha256": runner.batch.sha(reference_path),
                         "text": "Reference.", "direction": "Actor direction"}
            line = {"key": "old", "actor": "christian", "text": "Hello.",
                    "synthesisText": "Hello.", "textSha256": "source-fixture"}
            take = {**line, "path": str(take_path), "sha256": runner.batch.sha(take_path),
                    "referenceSha256": reference["sha256"]}
            runner.batch.save_json(assets / "cast.json", {"referenceText": reference["text"],
                "actors": {"christian": {"direction": reference["direction"]}}})
            runner.batch.save_json(assets / "catalog.json", {"lines": [line, {**line, "key": "missing"}]})
            runner.batch.save_json(root / "takes.json", {"revision": runner.batch.REVISION,
                "references": {"christian": reference}, "lines": {"old": take}})
            review = {"entries": {"old": {"rawSha256": take["sha256"], "review": {"acceptedForRelease": False}}}}
            runner.batch.save_json(root / "reviews.json", review)
            with patch.object(runner.batch, "ASSETS", assets):
                self.assertEqual(runner.pending_keys(root, False), ["missing"])
                self.assertEqual(runner.pending_keys(root, True), ["old", "missing"])
                review["entries"]["old"]["rawSha256"] = "superseded-raw"
                runner.batch.save_json(root / "reviews.json", review)
                self.assertEqual(runner.pending_keys(root, True), ["missing"])
                take_path.write_bytes(b"changed-take")
                self.assertEqual(runner.pending_keys(root, False), ["old", "missing"])
                reference_path.write_bytes(b"changed-reference")
                with self.assertRaisesRegex(RuntimeError, "Fixed reference changed"):
                    runner.pending_keys(root, False)

    def test_child_is_normal_finite_guarded_harness_and_waits_for_safe_cancel(self):
        with tempfile.TemporaryDirectory() as root:
            process = MagicMock()
            process.pid = 123
            process.wait.side_effect = [KeyboardInterrupt(), 0]
            context = MagicMock()
            context.__enter__.return_value = process
            record = MagicMock()
            with patch.object(runner.subprocess, "Popen", return_value=context) as launch:
                with self.assertRaises(KeyboardInterrupt):
                    runner.run_child(self.args(root), {}, record)
            command = launch.call_args.args[0]
            self.assertEqual(command[0:2], [runner.sys.executable, "-S"])
            self.assertTrue(command[2].endswith("voice-studio-batch.py"))
            self.assertEqual(command[command.index("--limit") + 1], "16")
            self.assertIn("--retry-rejected", command)
            self.assertEqual(process.wait.call_count, 2)
            process.terminate.assert_not_called()
            process.kill.assert_not_called()
            record.assert_called_once_with("recording", childPid=123, childLog=str(Path(root) / "logs/generation-batches.log"))

    def test_hidden_child_stdout_and_failure_trace_are_captured_and_forwarded(self):
        with tempfile.TemporaryDirectory() as root:
            process = MagicMock()
            process.pid = 456
            process.stdout = ["Generating actual-key\n", "RuntimeError: actual failure detail\n"]
            process.wait.return_value = 1
            context = MagicMock()
            context.__enter__.return_value = process
            with patch.object(runner.subprocess, "Popen", return_value=context) as launch, patch("builtins.print") as output:
                self.assertEqual(runner.run_child(self.args(root), {}, MagicMock()), 1)
            self.assertEqual(launch.call_args.kwargs["stdout"], runner.subprocess.PIPE)
            self.assertEqual(launch.call_args.kwargs["stderr"], runner.subprocess.STDOUT)
            log = (Path(root) / "logs/generation-batches.log").read_text(encoding="utf-8")
            self.assertIn("RuntimeError: actual failure detail", log)
            self.assertIn("Finite child exited 1", log)
            self.assertEqual(output.call_count, 2)

    def test_native_streaming_is_explicitly_forwarded_to_finite_child(self):
        with tempfile.TemporaryDirectory() as root:
            process = MagicMock()
            process.pid = 789
            process.stdout = []
            process.wait.return_value = 0
            context = MagicMock()
            context.__enter__.return_value = process
            args = self.args(root)
            args.stream_audio = True
            with patch.object(runner.subprocess, "Popen", return_value=context) as launch:
                self.assertEqual(runner.run_child(args, {}, MagicMock()), 0)
            self.assertIn("--stream-audio", launch.call_args.args[0])


if __name__ == "__main__":
    unittest.main()
