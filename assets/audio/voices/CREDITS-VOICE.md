# Recorded dialogue provenance

Dialogue is original game/book content used with the author's approval. Character
voices are synthetic, generated with the installed VoiceStudio VoxCPM2 sidecar.
They are not recordings of, or imitations of, real performers. Existing audiobook
OmniVoice samples, profiles and non-commercial weights are not production inputs.

## Generation

- Application: [VoiceStudio](https://github.com/debpalash/VoiceStudio), isolated
  VoxCPM2 engine, package `voxcpm==2.0.3`.
- Model: [OpenBMB VoxCPM2](https://huggingface.co/openbmb/VoxCPM2), Apache-2.0,
  revision `32279effe8c19989596f05d353d1447f51d9e915`.
- Each actor uses one original fixed synthetic reference, created from the
  recorded casting direction. `cast.json` identifies the directions; the release
  `manifest.json` binds references, exact dialogue and actual compressed takes
  by SHA-256. A requested seed is not claimed to be effective.
- Model loading preserves configured bfloat16 parameters and the publisher's
  weights. The development-only adapter constructs on CUDA and streams the
  checkpoint through bounded CPU mappings. It does not quantize the model.
- Final takes are trimmed, resampled to 48 kHz mono and compressed as Ogg Vorbis.
  The literal subtitles remain unchanged, including the author's approved
  synthesis-only pronunciation of Lothen.

## Checks and limitations

Independent local transcript checks use
[Systran faster-whisper-small.en](https://huggingface.co/Systran/faster-whisper-small.en)
(MIT), revision `d1d751a5f8271d482d14ca55d9e2deeebbae577f`. FFmpeg verifies
the actual decoded compressed audio. The manifest records measured transcript
errors, signal checks and listening status separately. Automated acceptance is
not a claim of human acting, accent or listening approval.

VoiceStudio, Python, speech/recognition models, FFmpeg and raw production WAVs
are development tools/data and are not included in the playable download.
The game's story/content license remains unchanged; the model's Apache-2.0
license is provenance, not a relicensing of the author's dialogue.
