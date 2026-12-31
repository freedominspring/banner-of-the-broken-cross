# Build Android from source

For a playable local build, use **Debug**. The APK installs as `com.barbelo.horde.android.recovery.test` alongside the official game and has separate saves. No release credentials are needed.

## Prepare a checkout

Start in a complete clone or extracted source folder containing [package.json](../package.json), the lockfile, `assets/`, `src-tauri/` and `android/`. Keep the original files and line endings. The build checks asset hashes and reuses the Windows icon and notices. Use a short checkout path without spaces.

Use PowerShell 7.4+, Git, Node.js 24 with npm, JDK 21 (Java source level 17), and Android SDK Command-line Tools installed under `cmdline-tools/latest`. Put `ffmpeg` and `ffprobe` on PATH for the voice checks. The first build needs network access for dependencies. Use a fresh shell and run the blocks in order from the repository root.

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$env:JAVA_HOME = (Resolve-Path -LiteralPath (Read-Host 'JDK root')).Path
$env:ANDROID_HOME = (Resolve-Path -LiteralPath (Read-Host 'Android SDK root')).Path
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:BARBELO_ANDROID_JAVA_HOME = $env:JAVA_HOME
$env:BARBELO_ANDROID_SDK = $env:ANDROID_HOME
$env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
& "$env:ANDROID_HOME\cmdline-tools\latest\bin\sdkmanager.bat" 'platform-tools' 'platforms;android-35' 'build-tools;35.0.0'
npm.cmd ci
```

Accept the SDK licenses when prompted. In a clone, npm's `prepare` configures local Git hooks. A source export without Git needs its matching `SOURCE-RELEASE.json` for that step. [Version checks](../scripts/version.mjs) read the working files. Commit and tag checks additionally use Git history and tags.

## Test and build

```powershell
npm.cmd run android:check
npm.cmd test -- tests/android-storage.test.ts tests/native-android-input.test.ts tests/save-slots.test.ts
npm.cmd run build
& '.\.toolchains\gradle-8.9\bin\gradle.bat' -p android --no-daemon --max-workers=1 :app:assembleDebug
```

- [android:check](../scripts/android-build.mjs) downloads and checks Gradle 8.9 on first use. It compiles the native shell and runs controller and storage JUnit tests without producing an APK. The project uses Android Gradle Plugin 8.7.3, compile/target SDK 35 and Build Tools 35.0.0.
- `npm.cmd run build` checks versions, sprites, voices and TypeScript, then builds the shared Windows and Android game into `dist/`. Voice validation can take time. Rebuild after changing game code or assets. [Gradle](../android/app/build.gradle) packages the existing `dist/` and does not run Vite itself.
- Debug uses Android's local debug signer. Reuse it for updates to your test app. The project refuses unsigned release packaging. `npm.cmd run android:build -- --with-test-apk` builds both variants and requires release credentials.

Verify the APK before installing it on an Android 10+ test device or emulator with current Android System WebView and OpenGL ES 3 / WebGL2.

```powershell
$apk = '.\android\app\build\outputs\apk\debug\app-debug.apk'
$tools = Join-Path $env:ANDROID_HOME 'build-tools\35.0.0'
& "$tools\apksigner.bat" verify --verbose --print-certs $apk
& "$tools\aapt.exe" dump badging $apk | Select-String '^package:|^launchable-activity:'
Get-FileHash -Algorithm SHA256 $apk
```

Check for the `.test` ID and matching version. Test offline startup, campaign and Horde, Back, controller connection, touch controls, background/resume and save reload. WebView inspection is enabled in Debug. `npm.cmd run android:smoke` is a separate integration harness requiring its configured emulator and both APKs.

## Saves and transfers

[MainActivity](../android/app/src/main/java/com/barbelo/horde/android/MainActivity.java) loads the bundled game offline. The [storage adapter](../src/engine/android-storage.ts) migrates existing WebView game keys once into app-private `banner_profile_storage_v1` preferences. Native commits take precedence over the WebView mirror. [Three save slots](../src/game/meta/save.ts) share `barbelo.save-slots.v1`.

In **Horde Mode → Threshold Archive → Archivist Salome's Desk → Profile**, choose **Export profile code**. Save a text file or copy the entire `BARBELO1` code. Open the intended destination slot, choose **Import profile code**, then **Review import**. Verify the slot before confirming replacement. **Load Game → Previous Saves** retains the previous occupant. Keep an independent export and never clear app data to resolve a signer mismatch.

## Signing an independent fork

Only the original signer can update `com.barbelo.horde.android.recovery`. The [public identity](../android/release-identity.json) contains a certificate fingerprint, which cannot sign an APK. For an independent fork, choose a unique application ID and keep the Java activity class unchanged. Create a new key once in a secure, empty directory outside the checkout. Keep a recoverable backup.

```powershell
$env:BARBELO_ANDROID_SIGNING_DIR = (Resolve-Path -LiteralPath (Read-Host 'Fork signing directory')).Path
$key = Join-Path $env:BARBELO_ANDROID_SIGNING_DIR 'release.keystore'
keytool -genkeypair -keystore $key -storetype PKCS12 -alias broken-cross -keyalg RSA -keysize 3072 -validity 10000
keytool -list -v -keystore $key -alias broken-cross
```

Use the same password for the store and key. In that directory, create a private UTF-8 `signing.json` containing a JSON object with one string field `storePassword`. Keep both files out of source control and downloads. Use regular files and a real directory without links.

In the fork's identity file set `packageId` and `certificateSha256` to your ID and the certificate's lowercase SHA-256 hex without separators. Update the ID assertion in [the package policy test](../tests/android-package-policy.test.ts). Preserve the signer checks.

Run `npm.cmd run android:build` to build, sign and verify. The APK is `releases/v<version>/android/banner-of-the-broken-cross-v<version>.apk`, alongside `android-release.json`. For each update retain that ID and signer and increase the version code, calculated as `major × 1000000 + minor × 1000 + patch`.
