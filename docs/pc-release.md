# Windows release and complete source

## Shared Windows and Android releases from v0.33.5

Build and verify both platforms from the same annotated source tag. Use `npm run release:pc -- --launcher-only` with the shared frontend and packaged native runtime, then stage the complete tagged source archive for `--package-only`. Include Windows and Android source and build inputs together. Ship the Setup EXE and Source Code Data companion inside the Windows setup ZIP, alongside the verified matching Android APK. Use the isolated installer and runtime checks before replacing the stable downloads.

## Historical Windows-only procedure from October 2026

The October 25–26 human instruction holds Android implementation, build,
signing, device/emulator and test work. Preserve the original v0.27.0 APK and
its original matching source as separately versioned data. Do not run
`release:windows`, `android:build`, Android QA or the old combined publication
workflow during this hold. `release:pc` is the separate Windows-only path.

Use a healthy verified D: source/work directory. Set `TEMP`, `TMP`,
`BANNER_PC_WORKDIR`, `BARBELO_NATIVE_TEST_ROOT`, `CARGO_HOME`, `CARGO_TARGET_DIR`
and the npm cache to owned D: locations; do not reuse a real save profile.
Install the Node version compatible with the included package lock, MSVC
Build Tools, the Rust MSVC toolchain required by `src-tauri/Cargo.toml`,
Windows .NET Framework and NSIS. For relocated tools, set `BANNER_VCVARS64`
to the Visual C++ environment script and `BANNER_MAKENSIS` to the NSIS
compiler at the root of its tool folder. Dependency versions are pinned by
`package-lock.json` and `src-tauri/Cargo.lock`. `npm ci` installs JavaScript
dependencies. Private signing keys and user saves are not build inputs.

Run `npm run version:check`, `npm run test:pc`, `npm run sprites:check`, and
`npm run voices:check` with `BBC_VOICE_FFMPEG` / `BBC_VOICE_FFPROBE` pointing to
verified local decoder binaries. Voice validation decodes the existing files;
it never synthesizes or recognizes speech. `npm run build:pc` builds the
shared Windows/browser frontend without compiling or testing Android.

`node scripts/native-desktop-package.mjs` compiles the C++ presenter and
packages the pinned Electron runtime. `node scripts/native-desktop-smoke.mjs`
tests the actual runtime and voice bus using a fresh test profile.
`node scripts/horde-icons-native-smoke.mjs` checks all nine real rendered
floors and exact rack purchases with documented synthetic setup; physical
controller checks are separate. `node scripts/installer-smoke.mjs` exercises
real isolated NSIS upgrade, separate-copy, source, uninstall and refusal cases.
`node scripts/browser-launcher-smoke.mjs` tests the real compiled loopback
server without opening the user's browser. Helpers compile normally with the
Windows C# compiler; no execution-policy override is needed or permitted.

`npm run release:pc -- --launcher-only` compiles the Rust/Tauri launcher after
the native runtime is ready. The native bundle uses its included Electron
runtime and does not download or install WebView2. Freeze the intentionally
tested source with the normal strict version hooks and immutable annotated
tag; never reuse a tag or commit generated binaries/caches.

Install the pinned Electron binary explicitly after `npm ci` with
`node node_modules/electron/install.js`. Electron 44.7.0 requires this step;
its bundled checksums remain enforced. Set `electron_config_cache` as well as
`ELECTRON_CACHE` to an owned D: cache. Keep all temp and dependency caches on D.
The existing compressed-voice check also needs FFmpeg and ffprobe; set
`BBC_VOICE_FFMPEG` and `BBC_VOICE_FFPROBE` to those executables. Qualification
used the verified FFmpeg 9.0.2 essentials build; no speech models are needed.

Set `BANNER_PRESERVED_ANDROID_SOURCE_ZIP` to the already verified original
v0.27.0 source ZIP supplied in the complete delivery. Its exact SHA-256 is
`bc38991d94ce180581a2c65a70658efc28aca50b245ae7b5d65647411d714882`.
`node scripts/pc-source-snapshots.mjs` exports the actual current PC tag with
command-local Git `core.autocrlf=false`, preserving source bytes and dialogue
catalog offsets. It copies the existing original Android archive unchanged
and checks the old APK hash; no Android export or build is performed.
The optional Source Code folder contains the complete current PC source ZIP;
extract all to a new D: folder to use it. Source inclusion is mandatory and
installation/extraction is optional. The original Android source remains an
unchanged companion in the complete setup delivery ZIP.

`npm run release:pc -- --package-only` builds the combined setup from the
qualified frontend/native launcher. Its complete matching Windows source ZIP
and metadata are in `Source Code Data` beside setup, all inside the complete
delivery ZIP. Standard NSIS EXEs have a 2 GiB limit; embedding the full source
caused an actual mapping failure in the qualified v0.27.1 attempt. Both child
and parent use normal zlib compression, preserving all integrity checks.
Selecting source validates companion hashes before game writes and copies
only the three declared files into `Source Code`. Missing/modified source
companions safely refuse that option; unselected source is not installed.
Inspect the
actual generated NSIS template and action/source pages. Verify extracted
contents and rebuild the PC from the delivered source archive before latest
qualification. Use only owned isolated test roots for installer lifecycle
checks; preserve primary/secondary registrations, modified files and saves.

The final A15/A16 ZIP contains the actual setup EXE, its source companion,
complete matching usable source, unchanged original APK and its original
source. Include Extract all/run setup instructions, component revisions and
inner-file/ZIP SHA-256 receipts. Replace only the matching qualified latest
ZIP in OneDrive writing/game; preserve older standalone EXEs/APKs, unrelated
releases and the fixed pre-incident archive. Local hash verification does not
prove cloud synchronization. Record actual install/version readback and all
unperformed tests truthfully. The human may amend, override, pause or resume.
