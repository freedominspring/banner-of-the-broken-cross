"""Hash-bound, resumable speech QA; never substitutes captions for ASR output.

Run with --run only after synthesis exits. No model loads in plan mode. Output
stays in the private production tree; this script does not publish game assets.
"""
from __future__ import annotations

import argparse
import array
import importlib.util
import math
import os
from pathlib import Path
import re
import subprocess
import sys
import time
import unicodedata

spec = importlib.util.spec_from_file_location("voice_batch", Path(__file__).with_name("voice-studio-batch.py"))
batch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(batch)

ASR_MODEL = "Systran/faster-whisper-small.en"
ASR_REVISION = "d1d751a5f8271d482d14ca55d9e2deeebbae577f"
NORMALIZATION = "bbc-asr-words-v1"
MAX_WER = 0.2
ENCODING_POLICY = "vorbis-mono-48k-q3-volume0.9-v1"
PARAMETERS = {"language": "en", "beam_size": 5, "temperature": 0.0,
              "condition_on_previous_text": False, "vad_filter": False,
              "initial_prompt": None, "word_timestamps": False}


def words(text):
    text = unicodedata.normalize("NFKC", text).lower().replace("‘", "'").replace("’", "'")
    text = re.sub(r"\b(?:lothen|loathe[- ]en)\b", "lothen", text)
    return re.findall(r"[^\W_]+(?:'[^\W_]+)*", text)


def diagnostics(expected, transcript):
    reference, recognized = words(expected), words(transcript)
    if not reference or not recognized:
        raise ValueError("Empty expected or recognized transcript")
    if len(recognized) > max(1000, len(reference) * 5):
        raise ValueError("Implausibly long recognized transcript")
    previous = list(range(len(recognized) + 1))
    for row, token in enumerate(reference, 1):
        current = [row]
        for col, heard in enumerate(recognized, 1):
            current.append(min(current[-1] + 1, previous[col] + 1, previous[col - 1] + (token != heard)))
        previous = current
    distance = previous[-1]
    return {"referenceWords": len(reference), "recognizedWords": len(recognized),
            "editDistance": distance, "wordErrorRate": distance / len(reference)}


def inspect_signal(ffmpeg, audio, text):
    # Duration cap bounds the decode buffer. Longer files are rejected, not cut.
    result = subprocess.run([str(ffmpeg), "-nostdin", "-v", "error", "-xerror",
        "-err_detect", "explode", "-i", str(audio), "-t", "301", "-map", "0:a:0",
        "-threads", "2", "-f", "f32le", "-acodec", "pcm_f32le", "-ar", "16000", "-ac", "1", "pipe:1"],
        capture_output=True, timeout=45, check=True, creationflags=subprocess.CREATE_NO_WINDOW)
    values = array.array("f")
    values.frombytes(result.stdout)
    if not values or any(not math.isfinite(value) for value in values):
        raise ValueError("Empty or nonfinite decoded audio")
    duration = len(values) / 16000
    count = len(text.split())
    if not max(0.15, count * 0.055) <= duration <= min(300, max(5, count * 1.6 + 3)):
        raise ValueError("Implausible speech duration")
    peak = max(abs(v) for v in values)
    rms = math.sqrt(sum(v * v for v in values) / len(values))
    clipped = sum(abs(v) >= 0.9999 for v in values) / len(values)
    active = 0
    for start in range(0, len(values), 320):
        block = values[start:start + 320]
        if math.sqrt(sum(v * v for v in block) / len(block)) >= 0.005:
            active += len(block)
    fraction = active / len(values)
    if peak < 0.015 or rms < 0.0024 or fraction < 0.08 or clipped > 0.005:
        raise ValueError("Silent, clipped, or excessively sparse audio")
    return {"duration": duration, "peak": peak, "rms": rms,
            "activeFraction": fraction, "clippedFraction": clipped, "passed": True}


def make_review(audio_hash, text, spoken, transcript, version, signal):
    measured = diagnostics(spoken, transcript)
    passed = measured["wordErrorRate"] <= MAX_WER and signal["passed"]
    return {"acceptedForRelease": passed, "transcriptReview": "verified" if passed else "failed",
        "listeningReview": "not-listened", "transcriptMethod": "asr", "listeningMethod": "none",
        "reviewerType": "tool", "reviewedBy": "faster-whisper automated transcript and FFmpeg signal QA",
        "reviewedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "audioSha256": audio_hash, "textSha256": batch.hashlib.sha256(text.encode()).hexdigest(),
        "synthesisTextSha256": batch.hashlib.sha256(spoken.encode()).hexdigest(),
        "actingReview": "not-verified", "accentReview": "not-verified", "signal": signal,
        "asr": {"tool": "faster-whisper", "version": version, "model": ASR_MODEL,
            "revision": ASR_REVISION, "language": "en", "parameters": {
                **PARAMETERS, "device": "cpu", "compute_type": "int8", "cpu_threads": 2, "num_workers": 1},
            "audioSha256": audio_hash, "expectedTextSha256": batch.hashlib.sha256(spoken.encode()).hexdigest(),
            "transcript": transcript, "passed": passed, "normalization": NORMALIZATION, "diagnostics": measured}}


def build_jobs(root, ledger, cast, catalog):
    jobs = []
    for actor, reference in ledger["references"].items():
        if actor not in cast["actors"] or reference["direction"] != cast["actors"][actor]["direction"]:
            raise ValueError(f"Stale actor direction: {actor}")
        if reference["text"] != cast["referenceText"]:
            raise ValueError(f"Stale reference transcript: {actor}")
        jobs.append(("reference:" + actor, reference, cast["referenceText"], cast["referenceText"], None))
    by_key = {line["key"]: line for line in catalog["lines"]}
    for key, take in ledger["lines"].items():
        line = by_key.get(key)
        if not line or any(take[field] != line[field] for field in ("actor", "text", "synthesisText", "textSha256")):
            raise ValueError(f"Stale or unknown take: {key}")
        if take["referenceSha256"] != ledger["references"][line["actor"]]["sha256"]:
            raise ValueError(f"Stale actor reference: {key}")
        jobs.append((key, take, line["text"], line["synthesisText"], root / "encoded" / (key + ".ogg")))
    for key, take, _, _, _ in jobs:
        path = Path(take["path"]).resolve()
        if not path.is_relative_to(root.resolve()) or batch.sha(path) != take["sha256"]:
            raise ValueError(f"Take/reference file integrity failed: {key}")
    return jobs


def prepare_audio(args, key, take, spoken, encoded, encodings, reviews):
    """Bounded media work only; this never imports a recognizer or approves words."""
    audio = encoded or Path(take["path"])
    previous = encodings["entries"].get(key, {})
    reviewed = reviews.get("entries", {}).get(key, {})
    spoken_hash = batch.hashlib.sha256(spoken.encode()).hexdigest()
    current_hash = batch.sha(audio) if audio.is_file() else None
    reusable = current_hash and (
        previous.get("rawSha256") == take["sha256"] and previous.get("audioSha256") == current_hash
        and previous.get("synthesisTextSha256") == spoken_hash and previous.get("policy") == ENCODING_POLICY
        or reviewed.get("rawSha256") == take["sha256"] and reviewed.get("audioSha256") == current_hash
        and reviewed.get("review", {}).get("synthesisTextSha256") == spoken_hash
        and reviewed.get("review", {}).get("acceptedForRelease")
    )
    if encoded and not reusable:
        encoded.parent.mkdir(parents=True, exist_ok=True)
        partial = encoded.with_suffix(".pending.ogg")
        subprocess.run([str(args.ffmpeg), "-nostdin", "-v", "error", "-y", "-i", take["path"],
            "-map_metadata", "-1", "-vn", "-ac", "1", "-ar", "48000", "-af", "volume=0.9",
            "-c:a", "libvorbis", "-q:a", "3", "-threads", "2", str(partial)],
            capture_output=True, timeout=45, check=True, creationflags=subprocess.CREATE_NO_WINDOW)
        signal = inspect_signal(args.ffmpeg, partial, spoken)
        partial.replace(encoded)
    else:
        signal = inspect_signal(args.ffmpeg, audio, spoken)
    audio_hash = batch.sha(audio)
    encodings["entries"][key] = {"rawSha256": take["sha256"], "audioPath": str(audio),
        "audioSha256": audio_hash, "synthesisTextSha256": spoken_hash, "policy": ENCODING_POLICY,
        "signal": signal, "transcriptReview": "pending", "acceptedForRelease": False}
    batch.save_json(args.root / "encodings.json", encodings)
    return audio, audio_hash, signal


def encode_jobs(args, jobs):
    path = args.root / "encodings.json"
    encodings = batch.read_json(path) if path.is_file() else {"version": 1, "entries": {}}
    review_path = args.root / "reviews.json"
    reviews = batch.read_json(review_path) if review_path.is_file() else {}
    for index, (key, take, _, spoken, encoded) in enumerate(jobs, 1):
        if batch.free_ram_mb() < 512:
            raise RuntimeError("Encoding stopped: available physical RAM is critically low")
        print(f"Preparing audio {index}/{len(jobs)}: {key}", flush=True)
        prepare_audio(args, key, take, spoken, encoded, encodings, reviews)
        if args.limit and index >= args.limit:
            break
    print("Compressed audio and decoded-signal records saved. No ASR model loaded; no transcript/listening/release approval added.", flush=True)


def review_jobs(args, jobs):
    receipt = batch.read_json(args.root / "asr-prepared.json")
    if receipt["model"] != ASR_MODEL or receipt["revision"] != ASR_REVISION or receipt["license"] != "MIT":
        raise ValueError("Unreviewed ASR model")
    model_dir = args.root / "models/whisper-small.en"
    for item in receipt["files"]:
        path = (model_dir / item["path"]).resolve()
        if not path.is_relative_to(model_dir.resolve()) or batch.sha(path) != item["sha256"]:
            raise ValueError("ASR model integrity failed")
    # Loading only after the memory/job lock and local model hashes pass.
    os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", OMP_NUM_THREADS="2")
    import faster_whisper
    from faster_whisper import WhisperModel
    model = WhisperModel(str(model_dir), device="cpu", compute_type="int8", cpu_threads=2,
                         num_workers=1, local_files_only=True)
    report_path = args.root / "reviews.json"
    report = batch.read_json(report_path) if report_path.exists() else {"version": 1, "entries": {}}
    report.update(model=ASR_MODEL, revision=ASR_REVISION, reviewPolicy="automated-transcript-and-signal",
                  asrPolicy={"normalization": NORMALIZATION, "maxWordErrorRate": MAX_WER})
    encoding_path = args.root / "encodings.json"
    encodings = batch.read_json(encoding_path) if encoding_path.is_file() else {"version": 1, "entries": {}}
    completed = 0
    for key, take, text, spoken, encoded in jobs:
        if batch.free_ram_mb() < 512:
            raise RuntimeError("QA stopped: available physical RAM is critically low")
        audio = encoded or Path(take["path"])
        previous = report["entries"].get(key)
        if (previous and previous.get("rawSha256") == take["sha256"] and audio.is_file()
                and previous.get("audioSha256") == batch.sha(audio)
                and previous.get("review", {}).get("acceptedForRelease")
                and previous["review"].get("synthesisTextSha256") == batch.hashlib.sha256(spoken.encode()).hexdigest()
                and previous["review"].get("asr", {}).get("revision") == ASR_REVISION):
            continue
        print(f"Reviewing {key}", flush=True)
        entry = {"rawSha256": take["sha256"], "audioPath": str(audio)}
        try:
            audio, audio_hash, signal = prepare_audio(args, key, take, spoken, encoded, encodings, report)
            # Deliberately no expected-transcript prompt/hotwords: this is an
            # independent content check, not forced alignment to the script.
            segments, _ = model.transcribe(str(audio), **PARAMETERS)
            transcript = " ".join(segment.text.strip() for segment in segments).strip()
            entry.update(audioSha256=audio_hash,
                         review=make_review(audio_hash, text, spoken, transcript, faster_whisper.__version__, signal))
            print(f"  accepted={entry['review']['acceptedForRelease']} WER={entry['review']['asr']['diagnostics']['wordErrorRate']:.3f}", flush=True)
        except (ValueError, subprocess.SubprocessError) as error:
            entry.update(error=str(error), review={"acceptedForRelease": False})
            print(f"  rejected: {error}", flush=True)
        report["entries"][key] = entry
        batch.save_json(report_path, report)
        completed += 1
        if args.limit and completed >= args.limit:
            break
    print("QA records saved; automated checks do not verify acting/accent. Nothing published or installed.", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("D:/BBC-VoiceStudio"))
    parser.add_argument("--ffmpeg", type=Path, default=Path("D:/runtime/VoiceStudio/project/.venv/Lib/site-packages/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v7.1.exe"))
    parser.add_argument("--limit", type=int, default=0)
    operation = parser.add_mutually_exclusive_group()
    operation.add_argument("--run", action="store_true")
    operation.add_argument("--encode-only", action="store_true", help="Prepare compressed clips and decoded-signal checks without loading ASR or approving transcripts.")
    args = parser.parse_args()
    ledger_file = args.root / "takes.json"
    if not ledger_file.is_file():
        print("No voice takes exist yet; no ASR model loaded.")
        if args.run or args.encode_only:
            raise RuntimeError("Generate candidate speech before QA")
        return
    ledger = batch.read_json(ledger_file)
    if ledger["revision"] != batch.REVISION:
        raise ValueError("Unreviewed synthesis checkpoint")
    jobs = build_jobs(args.root, ledger, batch.read_json(batch.ASSETS / "cast.json"),
                      batch.read_json(batch.ASSETS / "catalog.json"))
    print(f"{len(jobs)} reference/take QA jobs; run={args.run}; encodeOnly={args.encode_only}", flush=True)
    if not args.run and not args.encode_only:
        return
    with batch.HeavyJobLock():
        if args.encode_only:
            if batch.free_ram_mb() < 1024:
                raise RuntimeError("Media preparation needs 1024 MB available RAM; no model was loaded")
            encode_jobs(args, jobs)
            return
        if batch.free_ram_mb() < 3072:
            raise RuntimeError("Speech QA needs 3072 MB available RAM; no ASR model was loaded")
        review_jobs(args, jobs)


if __name__ == "__main__":
    main()
