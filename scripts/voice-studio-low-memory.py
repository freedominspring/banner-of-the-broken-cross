"""Run VoiceStudio's unchanged protocol with GPU-first model construction.

The stock loader first creates FP32 model parameters in system RAM, casts them,
loads the checkpoint, then moves them to CUDA. Create the language-model
parameters directly in their configured GPU precision instead. AudioVAE keeps
the installed loader's original construction/loading behavior. No quantization
or checkpoint changes; all overrides are confined to this worker process.
"""
from __future__ import annotations
import argparse
from contextlib import contextmanager
import importlib.metadata
import json
from pathlib import Path
import runpy
import struct
import sys

LOADER_ID = 'direct-cuda-streamed-checkpoint-v2'


class StreamedCheckpoint(dict):
    """Stock loader may append AudioVAE entries without materializing LM weights."""
    def __init__(self, filename):
        super().__init__()
        self.filename = str(filename)
        with open(filename, 'rb') as file:
            size, = struct.unpack('<Q', file.read(8))
            if not 0 < size <= 16 * 1024**2:
                raise RuntimeError('Unexpected safetensors header size.')
            header = json.loads(file.read(size))
        self.sizes = {key: value['data_offsets'][1] - value['data_offsets'][0]
                      for key, value in header.items() if key != '__metadata__'}

    def groups(self, limit=64 * 1024**2):
        group, size = [], 0
        for key, count in self.sizes.items():
            if group and size + count > limit:
                yield group
                group, size = [], 0
            group.append(key)
            size += count
        if group:
            yield group


@contextmanager
def streamed_checkpoint_loading(model_class, namespace, torch, safe_open, checkpoint):
    """Load identical weights with the stock copy routine, one bounded map at a time.

    A single largest tensor may exceed 64 MiB. Closing each safe_open mapping
    releases its resident pages instead of retaining the entire 4.6 GB CPU map
    while also holding the CUDA model. There is no quantization/offloading.
    """
    original_file = namespace['load_file']
    original_state = model_class.load_state_dict
    checkpoint = Path(checkpoint).resolve()

    def load_file(filename, *args, **kwargs):
        if Path(filename).resolve() == checkpoint:
            if args or kwargs:
                raise RuntimeError('Unexpected checkpoint loading options.')
            return StreamedCheckpoint(filename)
        return original_file(filename, *args, **kwargs)

    def load_state(instance, state, strict=True, assign=False):
        if not isinstance(state, StreamedCheckpoint):
            return original_state(instance, state, strict=strict, assign=assign)
        if strict or assign:
            raise RuntimeError('Reviewed streaming path requires stock strict=False copy loading.')
        expected = set(instance.state_dict())
        actual = set(state.sizes) | set(state)
        for group in state.groups():
            with safe_open(state.filename, framework='pt', device='cpu') as file:
                chunk = {key: file.get_tensor(key) for key in group if key not in state}
                original_state(instance, chunk, strict=False, assign=False)
                chunk.clear()
        original_state(instance, dict(state), strict=False, assign=False)
        return torch.nn.modules.module._IncompatibleKeys(sorted(expected - actual), sorted(actual - expected))

    namespace['load_file'] = load_file
    model_class.load_state_dict = load_state
    try:
        yield
    finally:
        namespace['load_file'] = original_file
        model_class.load_state_dict = original_state


@contextmanager
def configured_gpu_construction(model_class, torch):
    original = model_class.__init__

    def initialize(instance, config, tokenizer, audio_vae, *args, **kwargs):
        requested = kwargs.get('device') or getattr(config, 'device', 'cuda')
        if requested not in ('cuda', 'cuda:0', 'auto', None):
            raise RuntimeError('The low-memory production loader requires the reviewed CUDA device.')
        if config.dtype != 'bfloat16':
            raise RuntimeError('Unexpected model precision; review the loader before generation.')
        previous = torch.get_default_dtype()
        try:
            torch.set_default_dtype(torch.bfloat16)
            with torch.device('cuda'):
                original(instance, config, tokenizer, audio_vae, *args, **kwargs)
        finally:
            torch.set_default_dtype(previous)

    model_class.__init__ = initialize
    try:
        yield
    finally:
        model_class.__init__ = original


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--sidecar', type=Path, required=True)
    args = parser.parse_args()
    namespace = runpy.run_path(str(args.sidecar.resolve()), run_name='bbc_installed_voicestudio')
    sidecar_globals = namespace['main'].__globals__
    original_retry = sidecar_globals['_with_retries']

    def load_without_cpu_parameter_copy(load):
        # This hook is reached only after the original sidecar's ready frame,
        # and inside its loading heartbeat. Importing this file is lightweight.
        import torch
        import voxcpm.model.voxcpm2 as model_module
        from safetensors import safe_open
        VoxCPM2Model = model_module.VoxCPM2Model
        if importlib.metadata.version('voxcpm') != '2.0.3':
            raise RuntimeError('Unexpected VoxCPM version; review the GPU construction adapter.')
        if not torch.cuda.is_available() or not torch.cuda.is_bf16_supported():
            raise RuntimeError('Reviewed CUDA/bfloat16 hardware is unavailable; refusing a large CPU fallback.')
        free_vram, _ = torch.cuda.mem_get_info()
        if free_vram < 6 * 1024**3:
            raise RuntimeError('The voice worker needs at least 6 GiB free VRAM before loading.')
        print(f'Banner voice loader: {LOADER_ID}; free VRAM {free_vram // 1024**2} MiB', file=sys.stderr, flush=True)
        checkpoint = Path(__import__('os').environ['OMNIVOICE_VOXCPM_MODEL']) / 'model.safetensors'
        with configured_gpu_construction(VoxCPM2Model, torch), streamed_checkpoint_loading(
            VoxCPM2Model, model_module.__dict__, torch, safe_open, checkpoint
        ):
            return original_retry(load)

    sidecar_globals['_with_retries'] = load_without_cpu_parameter_copy
    return namespace['main']()


if __name__ == '__main__':
    sys.exit(main())
