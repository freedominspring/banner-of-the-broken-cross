# Native Windows desktop and OBS capture

Starting in v0.23.0, the Windows release uses a real Win32 window and a Direct3D11 DXGI swapchain. Electron renders the same Vite game, sprites, DOM menus and HUD to a shared GPU texture; the native presenter imports that texture and displays it without CPU pixel readback. This is not a borderless WebView2 window relabelled as exclusive fullscreen. The browser build remains ordinary WebGL2 and has no native Game Capture or exclusive-display capability.

## Display controls

Open Options / Settings → Graphics, from the title or gameplay Pause menu. Choose Windowed, Fullscreen (borderless), or Fullscreen (exclusive · Direct3D). Exclusive mode calls `IDXGISwapChain::SetFullscreenState` and verifies `GetFullscreenState`; a refusal is reported, not silently described as success. Preview changes revert after 15 seconds unless kept. Closing Settings also reverts an unconfirmed preview. Window size is available in Windowed mode and is clamped to the current monitor's usable area. Render resolution/scale are independent quality budgets, not a monitor-refresh selector.

From v0.23.4, fresh startup is borderless fullscreen with the Lowest graphics
preset; confirmed display choices and saved graphics settings are preserved.
The native compositor follows the selected frame cap instead of always running
at 120 FPS. See [the performance audit](performance.md) for budgets and test scope.

F11 toggles Windowed/Exclusive. Escape releases mouse capture and returns to Windowed. P opens and closes Pause. Backspace goes back. Click the gameplay canvas to capture the mouse for aiming and radial choices. The camera follows the character during ordinary movement. Hold Aim to steer it with the mouse or right stick. Menus release the cursor. Focus loss clears held input and uses the existing automatic pause rules. Controller polling retains Chromium gamepads and adds standard-index XInput fallback for Xbox controllers, including split-screen and rumble.

## OBS

Add Game Capture, choose Capture specific window, then select `[broken-cross-native.exe]: Banner of the Broken Cross`. The stable shortcut still launches `barbelo-horde.exe`, but the native child owns the capture surface. Windowed and borderless modes still use the same Direct3D surface. OBS can also use Window Capture; browser players must use browser/window capture.

Capture/exclusive support depends on the machine's graphics drivers and OBS environment. Development verification uses a disposable portable OBS profile and scene, without altering the user's OBS configuration, starting a stream or recording. Consult [OBS Game Capture](https://obsproject.com/kb/game-capture-source), [Electron offscreen rendering](https://www.electronjs.org/docs/latest/tutorial/offscreen-rendering) and [Microsoft DXGI fullscreen](https://learn.microsoft.com/en-us/windows/win32/api/dxgi/nf-dxgi-idxgiswapchain-setfullscreenstate).

## Save and install continuity

The uninstall registration, shortcut launcher, application identifier, profile schema, `barbelo.*` keys and BARBELO1 imports/exports remain unchanged. Both installed components are updated in place by the normal release procedure. Native active storage is `%LOCALAPPDATA%\com.barbelo.horde\NativeDesktop`. On its first production launch, the runtime copies the old WebView2 LevelDB into a disposable migration snapshot, reads only game keys from the legacy origin and retains one recoverable migration receipt. It verifies original file hashes and removes only its temporary snapshot. The old WebView2 storage is retained untouched. An occupied native profile is never overwritten. Browser storage remains attached to the existing browser origin as before.

## Development

`npm run desktop:build` builds the shared frontend, MSVC native DLL, pinned Electron runtime and native-configured NSIS installer. `npm run release:windows` additionally builds the combined installer, validates update fixtures, compacts release backups and patches detected installed components. A Windows x64 MSVC Build Tools/Windows SDK installation is required for the presenter. `npm run native:smoke` tests the packaged runtime with isolated storage. The non-Windows Tauri build and `tauri:dev` retain the legacy WebView frontend. New runtime licenses are included alongside the native executable; Playwright/test browsers are not shipped.
