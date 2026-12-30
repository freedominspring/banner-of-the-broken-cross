"""Small real CUDA adapter check, with no TTS checkpoint/model loading."""
import importlib.util
import json
from pathlib import Path
from types import SimpleNamespace
import tempfile
import torch
from safetensors import safe_open
from safetensors.torch import load_file, save_file

spec = importlib.util.spec_from_file_location('voice_adapter', Path(__file__).with_name('voice-studio-low-memory.py'))
adapter = importlib.util.module_from_spec(spec)
spec.loader.exec_module(adapter)

class Probe(torch.nn.Module):
    def __init__(self, config, tokenizer, audio_vae):
        super().__init__()
        self.linear = torch.nn.Linear(512, 512)
        self.norm = torch.nn.Parameter(torch.ones(512))

config = SimpleNamespace(dtype='bfloat16', device='cuda')
original_dtype = torch.get_default_dtype()
original_init = Probe.__init__
source = Probe(config, None, None)
state = source.state_dict()
expected = {key: value.to(dtype=torch.bfloat16) for key, value in state.items()}
torch.cuda.reset_peak_memory_stats()
with adapter.configured_gpu_construction(Probe, torch):
    target = Probe(config, None, None)
    assert all(p.device.type == 'cuda' and p.dtype == torch.bfloat16 for p in target.parameters())
    target.load_state_dict(state)
    assert all(torch.equal(value.cpu(), expected[key]) for key, value in target.state_dict().items())
assert Probe.__init__ is original_init
assert torch.get_default_dtype() == original_dtype
original_load_state = Probe.load_state_dict
with tempfile.TemporaryDirectory() as folder:
    checkpoint = Path(folder) / 'probe.safetensors'
    save_file(state, checkpoint)
    namespace = {'load_file': load_file}
    with adapter.configured_gpu_construction(Probe, torch), adapter.streamed_checkpoint_loading(Probe, namespace, torch, safe_open, checkpoint):
        streamed = Probe(config, None, None)
        lazy = namespace['load_file'](checkpoint)
        assert isinstance(lazy, adapter.StreamedCheckpoint)
        assert not lazy  # No CPU parameter tree is created.
        lazy['norm'] = state['norm']  # Same appended-state behavior as AudioVAE.
        result = streamed.load_state_dict(lazy, strict=False)
        assert not result.missing_keys and not result.unexpected_keys
        assert all(torch.equal(value.cpu(), expected[key]) for key, value in streamed.state_dict().items())
    assert namespace['load_file'] is load_file
assert Probe.load_state_dict is original_load_state
try:
    with adapter.configured_gpu_construction(Probe, torch):
        raise RuntimeError('fixture exception')
except RuntimeError:
    pass
assert Probe.__init__ is original_init
assert torch.get_default_dtype() == original_dtype
print(json.dumps({'passed': True, 'torch': torch.__version__, 'cuda': torch.version.cuda,
    'loader': adapter.LOADER_ID, 'gpuPeakBytes': torch.cuda.max_memory_allocated(),
    'checks': ['direct-cuda-bfloat16-allocation', 'loaded-parameter-equality', 'streamed-checkpoint-equality', 'loader-hooks-restored', 'global-dtype-restored', 'constructor-restored-on-exception'],
    'ttsModelLoaded': False}), flush=True)
