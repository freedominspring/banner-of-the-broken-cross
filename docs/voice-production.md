# Recorded voice production

## Current work: v0.27.0 (unreleased)

The user resumed the voice patch on 2026-10-15. v0.26.2 remains the last released and installed game until real recordings, packaging and the new release gates are complete. The v0.26.2-only emulator waiver does not apply here. Text inventory or unit-test success is not a claim that any game recording exists.

October 16, 16:20 UTC: all 816 actual clips are recorded and reviewed. Of these,
810 passed unchanged automated ASR/signal policy; the user explicitly approved
the six exact clips presented on the hash-bound listening page (three Christian,
two Natalie, one Narrator). `D:/BBC-VoiceStudio/listening-reviews.json` records
that chat verdict separately from `reviews.json`. The original six failed ASR
transcripts, diagnostics and signal results are retained verbatim. Their word
and listening approval is human, not a new ASR pass or an agent audition.
All-cast acting/accent and the 31 fixed-reference auditions remain unverified.
The finite heartbeat was deleted at the user's request; continue work in the
current chat, without recreating it. No release or installation is implied.

October 15, 14:30 UTC checkpoint: the isolated generation environment and all
eight pinned VoxCPM2 files are prepared and hash-verified (`prepared.json` on
D:). Independent speech QA is also prepared (`asr-prepared.json`). The finite
Christian generation attempt stopped at its memory preflight: 2729 MB
available versus the 4096 MB launch floor; no model was loaded and no take
exists. Seventy playback/catalog/runtime tests, nineteen Python production/QA
tests and three packer tests passed, plus the asset checker self-test. The
normal voice asset gate correctly fails because no complete recording manifest
exists yet. No setup/APK/play-copy update was produced by this preparation pass.

October 15, 20:58 UTC checkpoint: actual synthesis now works. Christian's fixed
synthetic reference (8.77 seconds) and first game line, “Same line. Same stones.
Hold.” (2.74 seconds), exist in the private production tree. Both passed signal
checks; independent transcript review remains pending. The first GPU-first load
was stopped at the 512 MB floor while the full CPU checkpoint map was resident.
The revised process-local adapter also streams the checkpoint in bounded CPU
mappings. A real CUDA probe verified exact loaded-parameter equality, restoration
of all hooks/default precision and no TTS-model loading in the probe itself.
The new real synthesis succeeded without reducing model precision or changing
weights. This is not a complete voice release or installed-copy update.

The independent first-reference and first-line reviews then passed at 21:01 UTC
with zero word errors on the actual WAV/reference and actual compressed Ogg.
The full 816-line resumable batch is now running; all 86 Christian lines were
generated before moving to Natalie. A quiet finite thread follow-up continues
the remaining production/release work. Full one-worker regression testing was
started but deliberately deferred before completion to preserve synthesis
headroom. It is not recorded as a pass or a game-test failure. The focused
runtime suites (237 tests), 22 Python safety/QA tests, three packer tests,
checker self-test, real GPU probe and TypeScript checks passed; actual recording
and full native/browser/Android/installer gates remain required.

At the October 15, 22:26 UTC follow-up, generation had preserved 406/816 game
lines and five fixed references before another unchanged 512 MB runtime-memory
stop. Christian, Natalie, Wayward and Bard line generation is complete; the
Narrator has 50/386 lines. All five references now passed independent ASR with
WER 0.000. Actual compressed-game-audio review is running separately; failed
transcript receipts remain rejected and require regeneration. These counts do
not claim acting/accent/listening review, complete coverage or installation.

The canonical dialogue inventory is `assets/audio/voices/catalog.json`. Regenerate it with `node scripts/voice-catalog.mjs --write` and verify it with `--check`. It evaluates the live story routes, including branches, and retains exact captions, source positions, text SHA-256, occurrence identities and conservative speaker aliases. Initial coverage is 823 occurrences / 816 role-and-text clips, 31 actors, 37 campaign scenes, both visions, eight intro captions, 198 existing barks and 12 new Orc barks. UI labels, item names and silent codex/loading text are not spoken dialogue.

`assets/audio/voices/cast.json` records the casting direction. Original audiobook profile IDs are provenance only; their non-commercial OmniVoice samples are not inputs. Jesus, Ontario Tomas, Thomas Eionling and the other book-one roles without an exact second-book cast binding have distinct original game assignments. Species/archetype variants have a fixed reference each, not random recasting per line. Preserve author-approved `Lothen → loathe-en` in synthesis only.

## Isolated VoiceStudio setup

`scripts/voice-studio-prepare.ps1` provisions an independent environment under `D:/BBC-VoiceStudio`, using VoiceStudio's bundled uv and the exact VoxCPM2 dependency pins from its installed sidecar provisioner. It does not change the original VoiceStudio app, audiobook data, profiles, environment file or default engine. The installed VoiceStudio sidecar itself performs synthesis; the game never contains or calls that development service.

The approved model is [openbmb/VoxCPM2](https://huggingface.co/openbmb/VoxCPM2), Apache-2.0, pinned to revision `32279effe8c19989596f05d353d1447f51d9e915`. Verify publisher LFS SHA-256 and file sizes, record all downloaded file hashes plus the installed sidecar hash in `D:/BBC-VoiceStudio/prepared.json`. Preserve one model tree, not per-release copies. Downloading dependencies/weights does not load the model.

Preparation now limits uv to two downloads/installs and one source build, with a
300-second HTTP timeout. This reuses the existing cache after the earlier
partial-wheel timeout; it does not erase downloads or load a speech model.

## Resumable candidate generation

Run `scripts/voice-studio-batch.py` with a normal stdlib Python (`-S` avoids unrelated user site customizations). Without `--generate` it only reports the plan. `--generate --actor christian --limit 1` creates a finite audition batch. `--generate` resumes the full inventory; unchanged valid takes are reused by identity and SHA-256.

`--retry-rejected` replaces only hash-matched failed QA takes/references and
missing/stale source bindings. A changed reference invalidates that actor's
old line bindings. Compact superseded hashes/reasons are retained, not redundant
raw-take copies. Normal resume verifies source text, synthesis text and actor
reference as well as the raw file hash.

Before creating the model process, the harness requires at least 4096 MB available physical RAM, the pinned local files and matching installed sidecar hash. It uses the isolated engine Python, no network service, offline model loading, two CPU threads and no real-person or OmniVoice references. Original synthetic actor references are generated from the recorded descriptions, then reused for every line of that actor. VoiceStudio's current sidecar does not apply a seed: do not call requested seeds deterministic. Actual references and retained final audio are canonical.

Raw references and candidate takes stay once on D:. `takes.json` records actor/reference IDs, exact text and synthesis overlay, hashes, parameters, actual duration/sample rate, signal checks and pending transcript/listening status. Signal checks reject empty, near-silent, clipped or implausibly timed takes. They are not a listening review, accent check or transcript proof. Do not mark a candidate accepted just because generation returned audio.

The child also sets PyTorch's supported `TORCH_COMPILE_DISABLE=1` to retain
eager GPU inference without compiler workers/Triton startup on this Windows
laptop. This setting is recorded in the take ledger and changes neither the
installed sidecar nor the checkpoint. During loading/synthesis, a five-second
receive cadence checks memory and terminates only the owned synthesis worker
if available physical RAM falls below 512 MB. The 4096 MB launch floor is not
a claim that all possible model-loading peaks will fit.

The process-local `direct-cuda-streamed-checkpoint-v2` adapter runs the unchanged
installed sidecar protocol. It creates configured bfloat16 LM parameters directly
on CUDA, then uses the stock PyTorch state-copy routine with bounded safetensors
mappings (64 MiB batches, or one larger indivisible tensor). The AudioVAE's
precision and stock construction are retained. The final loader hash and actual
precision/device go into `takes.json`. The real GPU probe checks parameter
equality against ordinary loading, including appended override entries. No
original VoiceStudio source or publisher checkpoint is edited.

The running user-facing cast ledger is `D:/Audiobooks/The Banner of the Broken Cross/The Dreadful King of Hell/audio/Game Voice Cast.md`. Update it with actual accepted and rejected references/takes and their production records. Keep the original `Voice Cast.md` unchanged. No VoiceStudio database profile ID is claimed for an actor that uses a local batch reference instead.

For a genuine content defect, `--key EXACT_CATALOG_KEY --retry-rejected
--limit 1` targets only that line through the normal guarded worker. Repeated
keys are allowed; unknown keys and actor/key mismatches fail before starting a
worker. This does not change source text, reference identity, model parameters,
memory safeguards or review criteria. Use it to repair the truncated Narrator
terrace line without blindly regenerating unrelated spelling/homophone cases.

## Independent speech checks

`scripts/voice-review-prepare.ps1` prepares a separate CPU recognizer environment
on D:, using faster-whisper 1.2.1 / CTranslate2 4.4.0 and the MIT-licensed
[Systran small.en conversion](https://huggingface.co/Systran/faster-whisper-small.en),
pinned to `d1d751a5f8271d482d14ca55d9e2deeebbae577f`. Publisher hashes and
local hashes go in `asr-prepared.json`; the original VoiceStudio environment is
not modified. Preparation does not load the recognizer.

Run `scripts/voice-review.py` with that environment's Python. The default is a
plan, with no model load. `--run --limit 2` reviews a finite batch; `--run`
resumes all existing candidate takes. It holds the same heavyweight-job lock
as generation/Android and requires 3072 MB available RAM. Recognition uses
local-only CPU int8, two threads and one worker, with no caption prompt or
hotwords. Original source text and actor-reference hashes must still match.

The tool encodes candidate Ogg Vorbis speech to `D:/BBC-VoiceStudio/encoded`,
then decodes and transcribes those actual compressed bytes. Hash-bound
`reviews.json` records the actual transcript, word-error diagnostics and signal
measurements. The only pronunciation alias is the existing author-approved
Lothen spelling. Failures remain failures; automated checks never claim an
acting/accent/listening review. Nothing is copied into game assets or installed
by this tool. The complete manifest/asset gate still runs before publication.

`--encode-only` is a separate model-free media step for times when synthesis
and ASR are held by their normal memory floors. It requires 1024 MB available
RAM and the same exclusive Banner job lock, compresses existing validated
takes, and decodes the actual output for signal checks. It never imports ASR,
approves words/listening, changes `reviews.json`, or writes game assets.
`encodings.json` retains raw/encoded/text hashes, the exact encoding policy and
signal-only results with release approval false. Later full QA reuses only
hash-matching compressed bytes and still independently transcribes them.
Previously accepted files are not re-encoded merely to prepare another batch.
The 4096 MB synthesis and 3072 MB ASR/emulator floors remain unchanged.

The 23:11 UTC follow-up preserved 437 game lines after the finite 64-take
generation attempt hit its runtime RAM floor at 45 saved takes. All fourteen
earlier rejected takes were replaced; those and 31 new Narrator lines entered
fresh compressed-audio ASR. Replacements are not automatically approved.

The next synthesis child uses PyTorch's documented native-allocator
`garbage_collection_threshold:0.8` to reclaim unused GPU allocations earlier
([PyTorch 2.11 memory management](https://docs.pytorch.org/docs/2.11/notes/cuda.html#memory-management)).
This is worker-only cache tuning, not a Windows memory diagnosis or a proven
fix for every generation peak. The alias environment variable is removed only
from the child environment; weights, model precision, loader and inference
parameters remain unchanged. New takes/references record `generationRuntime`
with exact allocator policy and batch-harness SHA-256. Existing recordings are
not retroactively relabelled. Twenty-seven Python checks pass, including child
environment isolation and reused-take provenance. Its first actual finite
sixteen-take batch completed normally, with the last take saved at 23:22:19 UTC,
bringing coverage to 445/816 lines. These sixteen takes still need independent
compressed-audio review. At the 23:26 UTC follow-up that review was held at its
normal 3072 MB preflight, with 930 MB available and no owned recording/review
worker remaining. This is one successful finite batch, not proof that every
future peak fits or that Windows memory is fixed. Keep all memory floors.

The user's subsequent retry successfully completed actual ASR: 445 current game
takes reviewed, 438 automated passes and seven rejections; five references
passed. Listening/acting/accent are still unverified. Those rejected takes are
not accepted merely because several disagreements involve spelling/homophones.

`voice-production-run.py --retry-rejected --batch-size 16 --max-batches 32`
continues finite generation children sequentially, rather than waiting for a
scheduler tick after every successful small batch. Its separate coordinator
mutex prevents duplicate drivers; every child still uses the normal shared
heavy-job mutex, integrity checks and memory floors. It stops at low memory,
child failure, no hash-verified candidate progress or its finite batch limit.
Cancellation waits for the current finite child to close safely rather than
terminating its parent and orphaning its sidecar. Its compact private
`production-run.json` records actual stage, PIDs and remaining candidate work;
it never claims transcript/acting approval, writes game assets or publishes.
Do not start ASR/encoding/Android during between-batch gaps while this parent is
live. Thirty-five Python checks pass, including hash-bound reuse, duplicate
driver exclusion, sequential execution, memory rechecks and safe cancellation.

The first sequential child completed, but the second exited 1 with coverage
457/816. Hidden Windows inherited stdout did not preserve its error details;
its cause is unconfirmed, not automatically another RAM failure. The runner
now explicitly pipes/forwards child output and appends it plus actual exit codes
to one private `logs/generation-batches.log`. Thirty-six Python checks pass,
including real trace preservation in a mocked child and safe pipe draining on
cancellation. A guarded one-line real recording probe is isolating the next
missing Narrator line; all saved candidates remain intact and require review.

That one-line probe completed normally, with full actual child output and exit
0 captured. Coverage is 458/816 and twenty new/replacement takes entered fresh
independent compressed-audio review. The earlier second-child failure did not
reproduce; its cause is still unconfirmed. Keep the explicit output capture and
use smaller guarded batches without weakening any review/memory threshold.

The actual 458-line review finished at 2026-10-16T00:03:47Z: 452 game takes
passed automated ASR/signal checks, six remain rejected, and all five references
passed. The next coordinator run uses eight-take batches (maximum 64), with full
output capture and unchanged preflight/runtime floors. This is still candidate
production, not listening/acting approval, publication or installation.

Review after the next guarded RAM stop completed at 2026-10-16T00:27:15Z:
466 game takes, 460 automated passes and six rejections; five references passed.
Small batches/cache tuning have not eliminated runtime memory peaks.

An explicit optional `--stream-audio` path now uses the installed VoxCPM2 native
[`generate_streaming` API](https://github.com/OpenBMB/VoxCPM#python-api), collecting
every CPU float waveform chunk in order. The separate process-local wrapper
hooks lazily inside the original post-ready loading heartbeat and restores all
temporary methods/argv. It does not change the original GPU weight loader,
publisher weights, fixed references, precision, inference steps/guidance or
source dialogue. No sentence splitting, missing chunks, artificial silence or
silent full-decode fallback is used. Unexpected/empty/nonfinite output or audio
over the existing 300-second review bound is rejected, not truncated.

New take/reference `generationRuntime` records the explicit native-streaming
mode and exact wrapper SHA-256 in addition to the batch-harness hash. Older
recordings retain their actual original metadata. Forty-three stdlib tests
pass, including native sample order, exact source/reference arguments, bounds,
safe cleanup, optional child flags and provenance. The first real single-line
streaming probe completed normally: 10.99 seconds, unchanged Narrator reference,
and actual compressed-audio signal/transcript QA passed (WER 0.03125, an
adviser/advisor spelling difference). Coverage is now 467/816, with 461 current
automated game passes and six rejections. Native-streaming sequential production
has resumed in finite sixteen-take children, with unchanged memory floors. This
one reviewed success does not establish acting quality or broader memory
stability, and no voice release/install has occurred.

`scripts/voice-pack.mjs` assembles only complete reviewed catalogs. Without
`--write`, it verifies references, original takes and actual encoded files but
does not alter game assets. With `--write`, it verifies every input before
copying the compressed recordings, writes the manifest last, and re-runs the
asset gate. It requires FFmpeg/FFprobe on PATH or explicit `--ffmpeg` /
`--ffprobe` paths (`BBC_VOICE_FFMPEG` / `BBC_VOICE_FFPROBE` also work). Normal
frontend builds now run `npm run voices:check`; the unfinished voice release
must fail that gate until the real complete recordings are present.

When an explicit human listening verdict resolves a recognizer disagreement,
the packer reads the optional isolated `listening-reviews.json`. It verifies
each approved raw/reference/compressed hash and the unchanged original automatic
receipt before using the human result. `mixed-reviewed` manifests require an
explicit policy on every clip: automatic clips remain `not-listened`, and only
the individually approved clips use `listening-reviewed`. Chat evidence binds
the originating thread, exact approval statement, recorded time and review-page
hash. Signal/decode checks, source coverage, fixed references and normal release
gates still apply. Mixed receipts count human versus ASR review per actual clip,
not by a global label; no threshold/normalizer is relaxed.
Git preserves the exact voice asset bytes (including JSON/source-text hashes)
instead of applying Windows newline conversion on checkout. The shared generated
notice has an explicit LF rule so its archive SHA also survives a clean restore.

## Development memory safeguards

Private progress ledgers are saved through a completed `.pending` file and an
atomic rename. After a real Windows access-denied replacement interrupted media
preparation, the shared writer now retries only Windows access/sharing/lock
errors (5/32/33), at most 20 attempts spaced 100 ms apart. It never unlinks or
truncates the original ledger, rewrites the pending payload between attempts,
claims a failed write succeeded, or bypasses a persistent permission error.
An actual Windows deny-delete reader-handle test and mocked transient/persistent
failure tests verify these properties. No speech/model/review policy changes.
The next newly generated takes record the changed harness hash; all existing
take provenance remains unchanged. Avoid holding a ledger read handle open
while its producer is saving.

Voice generation, independent speech QA and `scripts/android-smoke.mjs` share the Windows named mutex
`Local\BannerBrokenCrossHeavyJob-v1`. A second Banner heavyweight job refuses to
start, even when each individual RAM check would otherwise pass. Memory is
checked again while holding the lock: 4096 MB for synthesis and 3072 MB for speech QA/Android.
The Node guard's small hidden PowerShell helper releases its lock on stdin EOF;
Windows recovers the mutex if its owner exits. There is no resident service or
startup entry, and other applications are never killed. This coordinates Banner
jobs only; it is not a global memory limiter or a replacement for checking other
workloads. Voice startup failures now close the exact child created by the batch
runner, even when failure occurs before construction returns to main.

## Runtime and release gates

Recorded speech uses a separate lazy voice manifest/cache, not the eager SFX preload. Role-plus-exact-text keys prevent stale caption/audio binding. Actual ended events control story advancement and vision/intro progression; movement, pause and exit remain available. Missing/corrupt recordings fail safely. Menu/background pause retains the playback offset. Scene exit cancels stale loads. Narration is non-spatial; positioned speakers attenuate over full 3D distance even with mono enabled. Keep the voice/master volume controls and bounded cache for lower-memory PCs/phones.

The first actual browser speech smoke found that retrying a failed Horde line
through the presentation lane alone could be cancelled by the expired bark's
old timer. `BarkDirector.retryFailed()` retains at most one failed cue and
replays it as the normal current bark, waiting for its actual playback result.
It does not interrupt live speech, retry automatically, resurrect an invalid
enemy, or retain a cue across stop/scene teardown. The missing-clip/retry smoke
must pass on the rebuilt production frontend; the earlier failed run is not a
passing runtime receipt.

Package reviewed compressed clips under `assets/audio/voices`, and bind every catalog entry in `manifest.json`. Review and hash the actual encoded files, not only the source WAV. Verify exact coverage, reference consistency, licensing, signal/transcript checks and actor auditions before publication. Do not ship an empty manifest, placeholder clips, the raw production tree, weights, Python or VoiceStudio.

Build/test both PC and Android from the same final frontend. Use a fresh APK version code and the existing signing key/package identity; run isolated Android offline/touch/controller/pause/resume checks and native PC audio/fullscreen checks. Build the normal Upgrade/separate-copy/Uninstall/source-option setup, inspect its real pages, preserve fresh save baselines, then publish matching latest setup/APK and SHA-256-verified OneDrive copies. Only then update the primary desktop/browser play copies and record the immutable release commit/tag and asset hashes. Never extend the old Android testing exception or label this unfinished patch installed.
