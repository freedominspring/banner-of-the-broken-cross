# Windows development

Run these PowerShell commands from the checkout root on x64 Windows. Stop at
the first failed command. Use the browser for shared gameplay changes and the
packaged native runtime for Windows input, graphics, and save behavior.

## Prepare the checkout

Use Git LFS for the editable Blender library. In a Git clone, run
`git lfs pull` if `art/characters/banner-character-library.blend` is a text
pointer. The complete source archive in the Windows downloads already includes
the library. Keep the lockfiles, original asset bytes, and notices intact.

Use x64 Node.js 24 with npm. The lockfile includes Vite, TypeScript, Vitest,
Playwright, Electron, Koffi, and classic-level. Install optional packages too,
since they include platform binaries.

```powershell
node -p "process.version + ' ' + process.platform + ' ' + process.arch"
npm.cmd ci --include=dev --include=optional
npm.cmd run version:check
npm.cmd run test -- tests/graphics.test.ts tests/sprite-warm-03314.test.ts tests/native-recovery-03314.test.ts
```

## Browser and frontend

```powershell
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open `http://127.0.0.1:5173/` in a disposable browser profile with WebGL2.
Vite serves `src/` and `assets/` with live reload. Browser saves belong to
the browser profile and origin. Avoid port 4173, used by the installed primary
browser edition. Stop Vite with Ctrl+C.

```powershell
npm.cmd run build:pc
npm.cmd run preview -- --host 127.0.0.1 --port 5180 --strictPort
```

`build:pc` checks `tsconfig.pc.json` and creates `dist/`. Preview that
production output at `http://127.0.0.1:5180/`, then stop the server.
Check `dist/build-version.json` against `VERSION`. This local build omits
the wider sprite and voice validation run by `npm.cmd run build`.

## Native presenter and isolated play

Install Visual Studio 2022 Build Tools with Desktop development with C++,
the x64 MSVC toolset, and a Windows SDK. The presenter script invokes
`vcvars64.bat` and MSVC `cl` with C++17. Clang alone does not provide that
toolchain. For a different Visual Studio installation, set
`$env:BANNER_VCVARS64` to its full `VC\Auxiliary\Build\vcvars64.bat` path.

```powershell
node .\node_modules\electron\install.js
npm.cmd run native:package
```

The first command obtains the pinned Electron runtime if missing. Packaging
compiles `desktop-native/presenter.cpp` to `desktop-native/build/presenter.dll`,
recreates `desktop-native/build/runtime/`, copies the current `dist/` into
`resources/app/dist/`, and checks the native bindings. Close running test
copies before rebuilding. Repeat the frontend build after changing game code
or assets, then repackage. For a DLL compile check alone, run
`node scripts/native-presenter-build.mjs`. It leaves the packaged copy unchanged.

```powershell
$root = Join-Path ([IO.Path]::GetTempPath()) ("banner-dev-" + [guid]::NewGuid())
$env:BARBELO_NATIVE_TEST_ROOT = (New-Item -ItemType Directory -Path $root).FullName
& .\desktop-native\build\runtime\broken-cross-native.exe --native-test
```

**Keep `--native-test` on every manual launch.** The environment variable
alone does not enable isolation. Each process creates a fresh
`banner-native-test-<pid>` profile under an existing, absolute, unlinked
directory outside the runtime. Pick a fresh root if a profile already exists.
Normal launches can open the real primary profile under
`%LOCALAPPDATA%\com.barbelo.horde\NativeDesktop` and migrate older saves.
Keep profiles, exports, and logs out of commits and release files.

Electron loads `game://local/` offscreen. `desktop-native/main.cjs` passes
shared textures to the D3D11 presenter and routes Windows input through
`preload.cjs`. Try Windowed, Borderless, and Exclusive in Settings → Graphics.
F11 toggles exclusive mode, Escape releases capture and returns to windowed
mode, and P pauses. Close the game, then run `npm.cmd run native:smoke` in
the same shell for an isolated Playwright check. It needs an interactive
desktop and a GPU/driver supporting DXGI exclusive mode. Inspect the test
profile's `native-renderer.log` and `screenshots/native/`. For shared-texture
errors, check that both processes use the same graphics adapter.

## Optional Rust launcher

After native packaging, use Rust 1.90 or newer with the
`x86_64-pc-windows-msvc` host and Cargo. The versioned Tauri CLI comes from npm.

```powershell
rustc -vV
npm.cmd run tauri -- build --config src-tauri/native-bundle.conf.json --bundles nsis --no-bundle
```

With the default Cargo target directory, the result is
`src-tauri/target/release/barbelo-horde.exe`. This compiles the launcher only.
`src-tauri/src/lib.rs` looks for a sibling `native-runtime/broken-cross-native.exe`
and starts it without forwarding test flags. Use the child directly for
isolated testing. Tauri development without the child uses WebView2 and
cannot validate the native presenter.

These commands leave installed games untouched. A distributable Windows
setup also requires ownership manifests, installer checks, and matching
source and release payloads. Keep local outputs separate from official
packages. Follow the [sharing terms](../COPYRIGHT-AND-SHARING.txt) and retain
attribution and third-party notices. The code licenses and noncommercial
content license have different scopes.
