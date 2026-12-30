"""Stdlib-only checks for native chunk preservation and temporary lazy hooks."""
import array
from contextlib import contextmanager
import importlib.util
from pathlib import Path
import unittest
from unittest.mock import MagicMock, patch

spec = importlib.util.spec_from_file_location("voice_stream", Path(__file__).resolve().parents[1] / "scripts/voice-studio-streaming.py")
streaming = importlib.util.module_from_spec(spec)
spec.loader.exec_module(streaming)


class Chunk:
    ndim = 1
    def __init__(self, values):
        self.values = array.array("f", values)
    def astype(self, dtype, copy):
        if dtype != "float32" or copy is not False:
            raise AssertionError("Unexpected precision conversion")
        return self
    def tobytes(self, order):
        if order != "C":
            raise AssertionError("Unexpected memory order")
        return self.values.tobytes()


class StreamingTests(unittest.TestCase):
    def test_preserves_every_native_sample_order_and_exact_call_arguments(self):
        observed = {}
        class Model:
            def generate_streaming(self, *args, **kwargs):
                observed.update(args=args, kwargs=kwargs)
                try:
                    yield Chunk([.25, -.5])
                    yield Chunk([])
                    yield Chunk([.75, .125])
                finally:
                    observed["closed"] = True
        options = {"reference_wav_path": "fixed.wav", "prompt_text": "Fixed reference.",
                   "cfg_value": 2.0, "inference_timesteps": 10}
        samples = streaming.collected_stream(Model(), "Every exact source word.", **options)
        self.assertEqual(samples.tolist(), [.25, -.5, .75, .125])
        self.assertEqual(observed["args"], ("Every exact source word.",))
        self.assertEqual(observed["kwargs"], options)
        self.assertTrue(observed["closed"])

    def test_native_decoder_error_never_returns_partial_audio_and_closes_stream(self):
        closed = []
        class Model:
            def generate_streaming(self):
                try:
                    yield Chunk([.25])
                    raise RuntimeError("native failure")
                finally:
                    closed.append(True)
        with self.assertRaisesRegex(RuntimeError, "native failure"):
            streaming.collected_stream(Model())
        self.assertEqual(closed, [True])

    def test_invalid_shapes_nonfinite_empty_and_oversize_output_are_rejected(self):
        bad_shape = Chunk([.25])
        bad_shape.ndim = 2
        for chunks in ([bad_shape], [Chunk([float("nan")])], []):
            class Model:
                def generate_streaming(self):
                    yield from chunks
            with self.assertRaises(RuntimeError):
                streaming.collected_stream(Model())
        class Large:
            def generate_streaming(self):
                yield Chunk([.25, .5])
        with patch.object(streaming, "MAX_SAMPLES", 1):
            with self.assertRaisesRegex(RuntimeError, "nothing truncated"):
                streaming.collected_stream(Large())

    def test_hook_is_lazy_preserves_gpu_constructor_and_restores_on_error(self):
        calls = []
        @contextmanager
        def original(*args, **kwargs):
            calls.append((args, kwargs))
            yield
        class Vox:
            def generate(self):
                return "original"
            def generate_streaming(self):
                yield Chunk([.25])
        old_generate = Vox.generate
        namespace = {"configured_gpu_construction": original}
        provider = MagicMock(return_value=Vox)
        with self.assertRaisesRegex(RuntimeError, "fixture failure"):
            with streaming.native_streaming(namespace, provider):
                provider.assert_not_called()
                with namespace["configured_gpu_construction"]("model", device="cuda"):
                    self.assertEqual(Vox().generate().tolist(), [.25])
                self.assertIs(Vox.generate, streaming.collected_stream)
                raise RuntimeError("fixture failure")
        self.assertIs(namespace["configured_gpu_construction"], original)
        self.assertIs(Vox.generate, old_generate)
        self.assertEqual(calls, [(("model",), {"device": "cuda"})])

    def test_unsupported_streaming_api_refuses_without_a_silent_fallback(self):
        @contextmanager
        def original():
            yield
        class Old:
            def generate(self):
                return "old"
        namespace = {"configured_gpu_construction": original}
        with self.assertRaisesRegex(RuntimeError, "no reviewed native streaming API"):
            with streaming.native_streaming(namespace, lambda: Old):
                with namespace["configured_gpu_construction"]():
                    self.fail("Unsupported API entered construction")
        self.assertIs(namespace["configured_gpu_construction"], original)


if __name__ == "__main__":
    unittest.main()
