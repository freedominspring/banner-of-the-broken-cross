"""Sequential finite VoiceStudio batches, without loading a model in this parent.

Each child retains the normal integrity/memory/exclusive-job checks. Stop on
any failure or lack of progress; never spin, weaken QA, or publish candidates.
"""
from __future__ import annotations

import argparse
import importlib.util
from pathlib import Path
import subprocess
import sys
import time

spec = importlib.util.spec_from_file_location("voice_batch", Path(__file__).with_name("voice-studio-batch.py"))
batch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(batch)


def pending_keys(root, retry_rejected):
    cast = batch.read_json(batch.ASSETS / "cast.json")
    catalog = batch.read_json(batch.ASSETS / "catalog.json")
    ledger_path = root / "takes.json"
    ledger = batch.read_json(ledger_path) if ledger_path.is_file() else {"references": {}, "lines": {}}
    if ledger.get("revision", batch.REVISION) != batch.REVISION:
        raise RuntimeError("Existing take ledger uses another checkpoint.")
    review_path = root / "reviews.json"
    reviews = batch.read_json(review_path) if retry_rejected and review_path.is_file() else {}
    references = ledger.get("references", {})
    for actor, reference in references.items():
        if (actor not in cast["actors"] or reference["text"] != cast["referenceText"]
                or reference["direction"] != cast["actors"][actor]["direction"]
                or batch.sha(reference["path"]) != reference["sha256"]):
            raise RuntimeError(f"Fixed reference changed: {actor}")
    return [line["key"] for line in catalog["lines"]
            if not batch.reusable_take(ledger.get("lines", {}).get(line["key"]), line, references.get(line["actor"]))
            or batch.rejected_review(reviews, line["key"], ledger.get("lines", {}).get(line["key"]))
            or batch.rejected_review(reviews, "reference:" + line["actor"], references.get(line["actor"]))]


def run_child(args, state, record):
    command = [sys.executable, "-S", str(Path(__file__).with_name("voice-studio-batch.py")),
               "--root", str(args.root), "--studio", str(args.studio),
               "--generate", "--limit", str(args.batch_size)]
    if args.retry_rejected:
        command.append("--retry-rejected")
    if getattr(args, "stream_audio", False):
        command.append("--stream-audio")
    log_path = args.root / "logs/generation-batches.log"
    log_path.parent.mkdir(parents=True, exist_ok=True)
    with log_path.open("a", encoding="utf-8") as log:
        log.write(f"\nFinite child started {time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())}\n")
        log.flush()
        # Explicit pipes are necessary for a hidden Windows child: inherited
        # standard handles did not reliably reach the orchestration session.
        with subprocess.Popen(command, cwd=str(batch.REPO), creationflags=subprocess.CREATE_NO_WINDOW,
                              stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                              text=True, encoding="utf-8", errors="replace", bufsize=1) as process:
            record("recording", childPid=process.pid, childLog=str(log_path))

            def forward():
                for line in process.stdout:
                    log.write(line)
                    log.flush()
                    print(line, end="", flush=True)

            try:
                forward()
                result = process.wait()
                log.write(f"Finite child exited {result}\n")
                log.flush()
                return result
            except KeyboardInterrupt:
                # Drain the pipe while this finite child closes normally;
                # killing its harness would orphan the synthesis sidecar.
                print("Stop requested; waiting for this finite child to close safely.", flush=True)
                forward()
                process.wait()
                raise


def run_batches(args):
    args.root = args.root.resolve()
    state = {"version": 1, "parentPid": batch.os.getpid(), "batchSize": args.batch_size,
             "retryRejected": args.retry_rejected, "completedBatches": 0,
             "nativeStreamDecode": bool(getattr(args, "stream_audio", False)),
             "nothingPublishedOrInstalled": True}

    def record(stage, **values):
        state.update(stage=stage, updatedAt=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), **values)
        batch.save_json(args.root / "production-run.json", state)

    try:
        # Separate coordinator lock prevents duplicate drivers. Actual model
        # children still own the SAME heavy-job mutex used by ASR and Android.
        with batch.HeavyJobLock("Local\\BannerBrokenCrossProductionRun-v1"):
            pending = pending_keys(args.root, args.retry_rejected)
            record("preflight", remainingCandidateWork=len(pending), childPid=None)
            while pending and state["completedBatches"] < args.max_batches:
                available = batch.free_ram_mb()
                if available < 4096:
                    record("held-memory", availableMB=available)
                    raise RuntimeError(f"Sequential generation held: {available} MB available; 4096 MB required. No next child started.")
                print(f"Finite batch {state['completedBatches'] + 1}: {len(pending)} candidates need recording/replacement; {available} MB available.", flush=True)
                result = run_child(args, state, record)
                if result:
                    record("child-failed", childExitCode=result, childPid=None)
                    raise RuntimeError(f"Finite recording child exited {result}; preserved takes remain intact. No automatic retry.")
                following = pending_keys(args.root, args.retry_rejected)
                if len(following) >= len(pending):
                    record("stopped-no-progress", remainingCandidateWork=len(following), childPid=None)
                    raise RuntimeError("Recording made no verified candidate progress; stopping rather than looping.")
                pending = following
                state["completedBatches"] += 1
                record("between-batches", remainingCandidateWork=len(pending), childPid=None)
            record("candidate-generation-finished" if not pending else "batch-limit-reached",
                   remainingCandidateWork=len(pending), childPid=None)
            print(f"Stopped after {state['completedBatches']} sequential batches; {len(pending)} candidate jobs remain. Independent speech review and all release gates still required. Nothing installed.", flush=True)
    except KeyboardInterrupt:
        record("stopped-by-user", childPid=None)
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("D:/BBC-VoiceStudio"))
    parser.add_argument("--studio", type=Path, default=Path("D:/runtime/VoiceStudio/project"))
    parser.add_argument("--batch-size", type=int, default=16)
    parser.add_argument("--max-batches", type=int, default=32)
    parser.add_argument("--retry-rejected", action="store_true")
    parser.add_argument("--stream-audio", action="store_true")
    args = parser.parse_args()
    if not 1 <= args.batch_size <= 32 or not 1 <= args.max_batches <= 64:
        parser.error("Use finite batch-size 1..32 and max-batches 1..64.")
    run_batches(args)


if __name__ == "__main__":
    main()
