"""Resumeable offline game speech production using the installed VoiceStudio sidecar.

Weights and raw takes stay in one dedicated D: work area. Nothing here edits
audiobook profiles, starts a network service, or silently publishes unreviewed
speech. --plan works without torch; --generate requires memory headroom.
"""
from __future__ import annotations

import argparse
import array
import base64
import ctypes
import hashlib
import json
import math
import os
from pathlib import Path
import queue
import struct
import subprocess
import threading
import time
import wave

REPO = Path(__file__).resolve().parent.parent
ASSETS = REPO / "assets/audio/voices"
REVISION = "32279effe8c19989596f05d353d1447f51d9e915"
MAX_FRAME = 64 * 1024 * 1024
LOADER_ID = "direct-cuda-streamed-checkpoint-v2"
CUDA_ALLOCATOR = "backend:native,garbage_collection_threshold:0.8"
JSON_REPLACE_ATTEMPTS = 20


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8-sig"))


def save_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".pending")
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    # Windows readers/scanners can briefly deny an atomic rename. Retry only
    # the same completed pending file, never unlink/truncate the old ledger.
    # Persistent access/permission failures still stop the job with both files
    # preserved; this does not turn a failed write into a successful receipt.
    for attempt in range(JSON_REPLACE_ATTEMPTS):
        try:
            temporary.replace(path)
            return
        except PermissionError as error:
            if getattr(error, "winerror", None) not in (5, 32, 33) or attempt == JSON_REPLACE_ATTEMPTS - 1:
                raise
            time.sleep(0.1)


def sha(path):
    digest = hashlib.sha256()
    with Path(path).open("rb") as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def reusable_take(take, line, reference):
    return bool(take and reference
                and all(take.get(field) == line.get(field) for field in ("actor", "text", "synthesisText", "textSha256"))
                and take.get("referenceSha256") == reference["sha256"]
                and Path(take["path"]).is_file() and sha(take["path"]) == take["sha256"])


def rejected_review(report, key, take):
    entry = report.get("entries", {}).get(key, {})
    return bool(take and entry.get("rawSha256") == take["sha256"]
                and not entry.get("review", {}).get("acceptedForRelease"))


class MemoryStatus(ctypes.Structure):
    _fields_ = [("length", ctypes.c_ulong), ("load", ctypes.c_ulong)] + [
        (name, ctypes.c_ulonglong) for name in ("total", "available", "page_total", "page_available", "virtual_total", "virtual_available", "extended")
    ]


def free_ram_mb():
    if os.name != "nt":
        raise RuntimeError("This production harness requires an explicit Windows memory preflight.")
    status = MemoryStatus()
    status.length = ctypes.sizeof(status)
    if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
        raise RuntimeError("Cannot establish available physical memory.")
    return status.available // (1024 * 1024)


class HeavyJobLock:
    """Same Windows mutex as Android QA, with automatic crash recovery."""
    def __init__(self, name="Local\\BannerBrokenCrossHeavyJob-v1"):
        if os.name != "nt":
            raise RuntimeError("The reviewed heavyweight-job guard requires Windows.")
        self.api = ctypes.WinDLL("kernel32", use_last_error=True)
        self.api.CreateMutexW.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_wchar_p]
        self.api.CreateMutexW.restype = ctypes.c_void_p
        self.api.WaitForSingleObject.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
        self.api.WaitForSingleObject.restype = ctypes.c_ulong
        self.api.ReleaseMutex.argtypes = [ctypes.c_void_p]
        self.api.CloseHandle.argtypes = [ctypes.c_void_p]
        self.handle = self.api.CreateMutexW(None, False, name)
        if not self.handle:
            raise ctypes.WinError(ctypes.get_last_error())
        result = self.api.WaitForSingleObject(self.handle, 0)
        if result not in (0, 0x80):
            self.api.CloseHandle(self.handle)
            self.handle = None
            if result == 0x102:
                raise RuntimeError("Another Banner heavyweight job is running; finish it before starting voice generation or Android checks.")
            raise RuntimeError(f"Could not acquire heavyweight-job guard ({result}).")

    def __enter__(self):
        return self

    def __exit__(self, *_):
        if self.handle:
            self.api.ReleaseMutex(self.handle)
            self.api.CloseHandle(self.handle)
            self.handle = None


class Sidecar:
    def __init__(self, root, studio, stream_audio=False):
        prepared = read_json(root / "prepared.json")
        if prepared["revision"] != REVISION or prepared["license"] != "Apache-2.0":
            raise RuntimeError("Unreviewed model or license.")
        script = studio / "backend/engines/voxcpm2_subprocess/main.py"
        if sha(script) != prepared["sidecarSha256"]:
            raise RuntimeError("Installed VoiceStudio sidecar changed; review before generation.")
        adapter = REPO / "scripts/voice-studio-low-memory.py"
        self.loader = {"id": LOADER_ID, "sha256": sha(adapter),
                       "sidecarSha256": prepared["sidecarSha256"],
                       "parameterPrecision": "bfloat16", "device": "cuda",
                       "checkpointModified": False}
        for entry in prepared["files"]:
            path = root / "models/VoxCPM2" / entry["path"]
            if path.stat().st_size != entry["bytes"] or sha(path) != entry["sha256"]:
                raise RuntimeError(f"Model integrity failed: {entry['path']}")
        env = dict(os.environ)
        # Only this synthesis child uses the reviewed allocator policy. The
        # compatibility alias must not override it; never change the user's
        # global environment or pretend earlier takes used this setting.
        env.pop("PYTORCH_CUDA_ALLOC_CONF", None)
        env.update({
            "PYTHON_DOTENV_DISABLED": "1", "OMNIVOICE_DATA_DIR": str(root / "data"),
            "OMNIVOICE_ENV_FILE": str(root / "private.env"), "OMNIVOICE_CACHE_DIR": str(root / "cache"),
            "OMNIVOICE_TTS_BACKEND": "voxcpm2", "OMNIVOICE_VOXCPM_MODEL": str(root / "models/VoxCPM2"),
            "HF_HOME": str(root / "cache/hf"), "TORCH_HOME": str(root / "cache/torch"),
            "HF_HUB_OFFLINE": "1", "TRANSFORMERS_OFFLINE": "1", "OMP_NUM_THREADS": "2",
            # The installed sidecar requests torch.compile by default. Keep
            # eager GPU inference on this memory-constrained Windows laptop;
            # avoid extra compiler workers/Triton requirements. This changes
            # only our child environment, not the audiobook app or checkpoint.
            "TORCH_COMPILE_DISABLE": "1", "TORCHINDUCTOR_COMPILE_THREADS": "1",
            "PYTORCH_ALLOC_CONF": CUDA_ALLOCATOR,
            "PYTORCH_NO_CUDA_MEMORY_CACHING": "0",
        })
        self.runtime = {"cudaAllocator": env["PYTORCH_ALLOC_CONF"],
                        "cudaMemoryCachingDisabled": False, "torchCompileDisabled": True,
                        "cpuThreads": 2, "batchHarnessSha256": sha(Path(__file__)),
                        "nativeStreamDecode": bool(stream_audio)}
        command = [prepared["python"], str(adapter), "--sidecar", str(script)]
        if stream_audio:
            streaming = REPO / "scripts/voice-studio-streaming.py"
            self.runtime.update(streamingAdapterId="voxcpm2-native-streaming-v1",
                                streamingAdapterSha256=sha(streaming))
            command = [prepared["python"], str(streaming), "--adapter", str(adapter), "--sidecar", str(script)]
        root.joinpath("logs").mkdir(parents=True, exist_ok=True)
        self.log = root.joinpath("logs/synthesis-sidecar.log").open("ab")
        self.process = None
        try:
            self.process = subprocess.Popen(
                command, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                stderr=self.log, env=env, cwd=str(root), creationflags=subprocess.CREATE_NO_WINDOW,
            )
            self.frames = queue.Queue(maxsize=4)
            threading.Thread(target=self._reader, daemon=True).start()
            if self.receive(60).get("op") != "ready":
                raise RuntimeError("VoiceStudio sidecar did not identify itself.")
        except BaseException:
            # Construction can fail before main() reaches its finally block.
            # Never leave our own potentially model-loading child behind.
            self.close()
            raise

    def _reader(self):
        try:
            while True:
                header = self.process.stdout.read(4)
                if len(header) != 4:
                    raise EOFError("VoiceStudio sidecar stopped; inspect its log.")
                size, = struct.unpack("!I", header)
                if not 0 < size <= MAX_FRAME:
                    raise RuntimeError("Invalid VoiceStudio frame size.")
                body = bytearray()
                while len(body) < size:
                    chunk = self.process.stdout.read(size - len(body))
                    if not chunk:
                        raise EOFError("Incomplete VoiceStudio frame.")
                    body.extend(chunk)
                self.frames.put(json.loads(body))
        except Exception as error:
            self.frames.put(error)

    def receive(self, timeout):
        try:
            frame = self.frames.get(timeout=timeout)
        except queue.Empty:
            raise TimeoutError("VoiceStudio response timed out.") from None
        if isinstance(frame, Exception):
            raise frame
        if frame.get("op") == "error":
            raise RuntimeError(frame.get("message", "VoiceStudio synthesis failed"))
        return frame

    def generate(self, text, reference=None, description=None):
        request = {"op": "synthesize", "text": text, "guidance_scale": 2.0, "num_step": 10}
        if reference:
            request.update(ref_audio=str(reference["path"]), ref_text=reference["text"])
        if description:
            request["description"] = description
        body = json.dumps(request).encode("utf-8")
        self.process.stdin.write(struct.pack("!I", len(body)) + body)
        self.process.stdin.flush()
        deadline = time.monotonic() + 900
        while time.monotonic() < deadline:
            if free_ram_mb() < 512:
                # Stop only this harness's own synthesis child, including
                # during cold loading, before waiting for another long frame.
                self.process.terminate()
                raise RuntimeError("Voice synthesis stopped safely: available physical RAM fell below 512 MB.")
            try:
                frame = self.receive(min(5, max(1, deadline - time.monotonic())))
            except TimeoutError:
                if self.process.poll() is not None:
                    raise RuntimeError("VoiceStudio stopped during synthesis.") from None
                continue
            if frame.get("op") == "audio":
                if frame.get("sample_rate") != 48000:
                    raise RuntimeError("Unexpected VoiceStudio sample rate.")
                return base64.b64decode(frame["audio_pcm_b64"], validate=True)
        raise TimeoutError("VoiceStudio generation exceeded fifteen minutes.")

    def close(self):
        try:
            if self.process is not None and self.process.poll() is None:
                try:
                    body = b'{"op":"shutdown"}'
                    self.process.stdin.write(struct.pack("!I", len(body)) + body)
                    self.process.stdin.flush()
                    self.process.wait(timeout=15)
                except (OSError, subprocess.TimeoutExpired, ValueError):
                    # Only the exact child this harness created, never another app.
                    self.process.terminate()
                    try:
                        self.process.wait(timeout=10)
                    except subprocess.TimeoutExpired:
                        self.process.kill()
                        self.process.wait(timeout=10)
        finally:
            if self.process is not None:
                for stream in (self.process.stdin, self.process.stdout):
                    if stream is not None:
                        stream.close()
            self.log.close()


def write_checked_wav(path, pcm, text):
    samples = array.array("h")
    samples.frombytes(pcm)
    if not samples:
        raise RuntimeError("Empty voice take.")
    peak = max(abs(value) for value in samples)
    if peak < 500:
        raise RuntimeError("Near-silent voice take rejected.")
    threshold = max(60, round(peak * 0.012))
    block = 480  # ten milliseconds; retain a margin around voiced content
    first, last = 0, len(samples)
    while first + block < last and max(abs(v) for v in samples[first:first + block]) < threshold:
        first += block
    while last - block > first and max(abs(v) for v in samples[last - block:last]) < threshold:
        last -= block
    samples = samples[max(0, first - 7200):min(len(samples), last + 9600)]
    duration = len(samples) / 48000
    words = len(text.split())
    if not max(0.15, words * 0.055) <= duration <= max(5, words * 1.6 + 3):
        raise RuntimeError(f"Implausible voice duration {duration:.2f}s for {words} words.")
    rms = math.sqrt(sum(value * value for value in samples) / len(samples))
    clipped = sum(abs(value) >= 32760 for value in samples) / len(samples)
    if rms < 80 or clipped > 0.005:
        raise RuntimeError("Silent or clipped voice take rejected.")
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(48000)
        out.writeframes(samples.tobytes())
    return {"path": str(path), "sha256": sha(path), "sampleRate": 48000, "duration": duration,
            "peak": peak, "rms": rms, "clippedFraction": clipped, "signalPassed": True,
            "transcriptReview": "pending", "listeningReview": "pending", "acceptedForRelease": False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("D:/BBC-VoiceStudio"))
    parser.add_argument("--studio", type=Path, default=Path("D:/runtime/VoiceStudio/project"))
    parser.add_argument("--generate", action="store_true")
    parser.add_argument("--limit", type=int, default=0, help="Optional finite audition batch; zero means all lines.")
    parser.add_argument("--actor", action="append", help="Generate only these canonical actors (repeatable); default is the complete cast.")
    parser.add_argument("--key", action="append", help="Record only these exact catalog keys (repeatable), preserving their source text and normal QA/memory checks.")
    parser.add_argument("--retry-rejected", action="store_true", help="Replace only hash-matched QA rejections, missing/stale takes, or takes tied to a replaced reference.")
    parser.add_argument("--stream-audio", action="store_true", help="Use the installed model's native streaming decoder in this worker; record its exact wrapper hash on new takes only.")
    args = parser.parse_args()
    cast = read_json(ASSETS / "cast.json")
    catalog = read_json(ASSETS / "catalog.json")
    entries = catalog["lines"]
    lines = list(entries.values()) if isinstance(entries, dict) else entries
    missing = sorted({line["actor"] for line in lines} - set(cast["actors"]))
    if missing:
        raise RuntimeError(f"Uncast source roles: {missing}")
    if args.key:
        unknown = set(args.key) - {line["key"] for line in lines}
        if unknown:
            raise RuntimeError(f"Unknown recording keys: {sorted(unknown)}")
        lines = [line for line in lines if line["key"] in set(args.key)]
    if args.actor:
        unknown = set(args.actor) - set(cast["actors"])
        if unknown:
            raise RuntimeError(f"Unknown audition actors: {sorted(unknown)}")
        lines = [line for line in lines if line["actor"] in args.actor]
        if args.key and set(args.key) - {line["key"] for line in lines}:
            raise RuntimeError("Selected recording keys do not belong to the selected actors.")
    priority = {actor: index for index, actor in enumerate(("christian", "natalie", "wayward", "bard", "narrator"))}
    lines.sort(key=lambda line: (priority.get(line["actor"], 100), line["actor"], line["key"]))
    print(json.dumps({"lines": len(lines), "actors": len({line['actor'] for line in lines}),
                      "freeRamMB": free_ram_mb(), "generationRequested": args.generate}), flush=True)
    if not args.generate:
        return
    if free_ram_mb() < 4096:
        raise RuntimeError("Voice generation held: at least 4096 MB free physical RAM required. No model was loaded.")
    with HeavyJobLock():
        if free_ram_mb() < 4096:
            raise RuntimeError("Voice generation held: at least 4096 MB free physical RAM required. No model was loaded.")
        generate_batch(args, cast, lines)


def generate_batch(args, cast, lines):
    root = args.root.resolve()
    ledger_path = root / "takes.json"
    ledger = read_json(ledger_path) if ledger_path.exists() else {
        "version": 1, "model": cast["model"], "revision": REVISION, "engine": cast["engine"],
        "license": cast["license"], "voiceStudioProfileIds": None,
        "profileNote": "Batch reference identities, not fabricated VoiceStudio database profiles.",
        "seedApplied": False, "steps": 10, "guidance": 2.0, "references": {}, "lines": {},
        "torchCompileDisabled": True, "cpuThreads": 2,
    }
    if ledger["revision"] != REVISION:
        raise RuntimeError("Existing take ledger belongs to a different checkpoint.")
    report_file = root / "reviews.json"
    report = read_json(report_file) if args.retry_rejected and report_file.is_file() else {}
    retried_references = set()
    sidecar = Sidecar(root, args.studio, stream_audio=getattr(args, "stream_audio", False))
    try:
        if ledger.get("loader") not in (None, sidecar.loader):
            raise RuntimeError("Existing takes use a different loader; review their provenance before resuming.")
        ledger["loader"] = sidecar.loader
        count = 0
        for line in lines:
            actor, key = line["actor"], line["key"]
            existing = ledger["lines"].get(key)
            if free_ram_mb() < 512:
                raise RuntimeError("Memory critically low; stopping this owned synthesis worker safely.")
            reference = ledger["references"].get(actor)
            retry_reference = actor not in retried_references and rejected_review(report, "reference:" + actor, reference)
            if not reference or retry_reference:
                print(f"Creating fixed synthetic reference: {actor}", flush=True)
                pcm = sidecar.generate(cast["referenceText"], description=cast["actors"][actor]["direction"])
                previous_reference = reference
                reference = write_checked_wav(root / "references" / f"{actor}.wav", pcm, cast["referenceText"])
                reference.update(text=cast["referenceText"], actor=actor, referenceId=f"bbc-vo-v1-{actor}",
                                 direction=cast["actors"][actor]["direction"], noRealPersonReference=True,
                                 noOmniVoiceReference=True, generationRuntime=sidecar.runtime)
                ledger["references"][actor] = reference
                if previous_reference:
                    ledger.setdefault("superseded", []).append({"key": "reference:" + actor, "sha256": previous_reference["sha256"], "reason": "Independent QA rejection; replaced original synthetic reference."})
                retried_references.add(actor)
                save_json(ledger_path, ledger)
            elif (reference["text"] != cast["referenceText"] or reference["direction"] != cast["actors"][actor]["direction"]
                  or sha(reference["path"]) != reference["sha256"]):
                raise RuntimeError(f"Fixed actor reference/direction changed: {actor}")
            if reusable_take(existing, line, reference) and not rejected_review(report, key, existing):
                continue
            print(f"Generating {key} ({actor})", flush=True)
            spoken = line.get("synthesisText", line["text"])
            pcm = sidecar.generate(spoken, reference=reference)
            take = write_checked_wav(root / "takes" / f"{key}.wav", pcm, spoken)
            take.update(key=key, actor=actor, text=line["text"], synthesisText=spoken,
                        textSha256=hashlib.sha256(line["text"].encode("utf-8")).hexdigest(),
                        referenceSha256=reference["sha256"], generationRuntime=sidecar.runtime,
                        generatedAt=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
            ledger["lines"][key] = take
            if existing:
                ledger.setdefault("superseded", []).append({"key": key, "sha256": existing["sha256"], "reason": "Independent QA rejection or stale source/reference binding."})
            save_json(ledger_path, ledger)
            count += 1
            if args.limit and count >= args.limit:
                break
    finally:
        sidecar.close()
    print("Candidate takes saved. Transcript/acting review and packaging remain required; nothing installed.", flush=True)


if __name__ == "__main__":
    main()
