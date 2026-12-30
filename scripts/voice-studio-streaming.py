"""Worker-only native VoxCPM2 streaming decode around the unchanged GPU loader.

Keep the installed VoiceStudio protocol, checkpoint, fixed references and model
precision. Accumulate every native CPU waveform chunk in order; never truncate
speech or claim that changing decode mode is transcript/acting approval.
"""
from __future__ import annotations

import argparse
import array
from contextlib import contextmanager
import math
from pathlib import Path
import runpy
import sys

STREAM_ID = "voxcpm2-native-streaming-v1"
MAX_SAMPLES = 48000 * 300


def collected_stream(model, *args, **kwargs):
    stream = model.generate_streaming(*args, **kwargs)
    samples = array.array("f")
    try:
        for chunk in stream:
            if getattr(chunk, "ndim", None) != 1:
                raise RuntimeError("Unexpected native streaming waveform shape.")
            block = array.array("f")
            block.frombytes(chunk.astype("float32", copy=False).tobytes(order="C"))
            if len(samples) + len(block) > MAX_SAMPLES:
                raise RuntimeError("Native streaming audio exceeds the 300-second review bound; nothing truncated or accepted.")
            if any(not math.isfinite(value) for value in block):
                raise RuntimeError("Native streaming returned nonfinite audio.")
            samples.extend(block)
    finally:
        stream.close()
    if not samples:
        raise RuntimeError("Native streaming returned no audio.")
    return samples


def voxcpm_class():
    # Reached only inside the existing post-ready model-loading heartbeat.
    from voxcpm import VoxCPM
    return VoxCPM


@contextmanager
def native_streaming(loader_globals, class_provider=voxcpm_class):
    original_construction = loader_globals["configured_gpu_construction"]
    patched = []

    @contextmanager
    def construction(*args, **kwargs):
        cls = class_provider()
        if not any(existing is cls for existing, _ in patched):
            if not callable(getattr(cls, "generate_streaming", None)):
                raise RuntimeError("Installed VoxCPM has no reviewed native streaming API.")
            patched.append((cls, cls.generate))
            cls.generate = collected_stream
        with original_construction(*args, **kwargs):
            yield

    loader_globals["configured_gpu_construction"] = construction
    try:
        yield
    finally:
        loader_globals["configured_gpu_construction"] = original_construction
        for cls, original in reversed(patched):
            cls.generate = original


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--adapter", type=Path, required=True)
    parser.add_argument("--sidecar", type=Path, required=True)
    args = parser.parse_args()
    namespace = runpy.run_path(str(args.adapter.resolve()), run_name="bbc_gpu_weight_loader")
    loader_globals = namespace["main"].__globals__
    original_argv = sys.argv
    try:
        sys.argv = [str(args.adapter.resolve()), "--sidecar", str(args.sidecar.resolve())]
        with native_streaming(loader_globals):
            return namespace["main"]()
    finally:
        sys.argv = original_argv


if __name__ == "__main__":
    sys.exit(main())
