# Release numbering and Git history

Each completed change is a local Git commit and an annotated `vMAJOR.MINOR.PATCH` tag. Historical commits before v0.1.0 remain intact. v0.1.0 is the preserved playable baseline; v0.2.0 introduces the new access menus.

Use PATCH for fixes, MINOR for new backward-compatible features, and MAJOR for incompatible changes. Increase exactly one step; reset lower components for minor/major releases. Release numbers and tags cannot be reused or moved. The independent profile schema version (`SAVE_VERSION`) changes only when the save format requires migration.

Before the next commit:

```sh
npm run version:bump -- patch "Describe the fix"
# Use minor or major instead of patch when appropriate.
npm run build
npm test
git add <changed-files>
git commit -m "v0.2.1: Describe the fix"
```

Expand the generated changelog line into detailed release notes before committing. Keep gameplay and balance changes, fixes, and platform verification in the tracked `CHANGELOG.md` so each tag and source download carries its matching notes.

The bump command synchronizes package.json, package-lock.json, VERSION, Tauri configuration, Cargo.toml and the application entry in Cargo.lock, then adds the dated CHANGELOG.md entry. The menu version and leaderboard build ID read package.json directly.

`npm run version:check` runs before builds and tests. The pre-commit hook validates the staged files, requires the next release number and matching changelog, and rejects an existing release tag. The commit-msg hook requires `vVERSION: description`. The post-commit hook creates the corresponding annotated tag automatically.

The hooks are enabled in this repository through its local `core.hooksPath`. `npm install` also installs them through `prepare`; on another clone, run `npm run hooks:install` if necessary. Do not bypass these hooks for ordinary changes. Build and test each release before committing it.

Inspect history with `git log --oneline --decorate` and `git tag --list`. No remote repository is configured; commits and tags are local until a remote is supplied. To inspect an earlier release without altering this checkout, use `git worktree add --detach <new-directory> v0.1.0`.

## Legacy downloaded installer upgrades (v0.11.2–v0.25.0)

This section records the earlier workflow. The latest-only v0.26.0 policy below replaces its packaging/publication commands and maintenance choices while preserving primary saves and installed locations.

Both the combined installer and standalone desktop installer detect an older installed version and offer an in-place update, without running the old uninstaller. The combined installer defaults to Update installed components; a desktop-only installation stays desktop-only, a browser-only installation stays browser-only, and both are updated when both are installed. Modify / repair explicitly permits adding components and repairing files. Existing component directories are reused, not duplicated. Cancelling before installation leaves the existing game intact. Saves/profile keys, application identity and local browser origin remain unchanged. Newer installed releases cannot be downgraded by these installers.

Browser releases carry `version.json` and register `BrowserVersion`; older browser installs without that metadata are recognized by their registered directory and actual launcher/index files, then offered an update. Browser files are updated in place with `SetOverwrite ifdiff` and preserved payload timestamps; unchanged packaged assets are skipped on subsequent updates. Explicit repair may overwrite packaged files; unrelated files are never mirrored/deleted. Development's `update:windows` uses content hashes to copy only changed browser files and normalizes legacy timestamps. Before v0.23.0 the desktop was one packed executable. Starting with v0.23.0, the same installer/shortcut identity updates the stable launcher and its sibling `native-runtime` files in place; native profile storage stays outside that application directory. This is a full downloadable installer with an update workflow, not a binary-delta download or a background Internet updater.

`release:windows` runs 50 isolated real-NSIS smoke checks before packaging: fresh, desktop-only, browser-only, both, legacy browser, already-current reruns, newer-version refusal, component/path/save preservation and child-installer failure propagation. Fixtures use unique temporary directories and registry keys, never the user's real install. Unit tests cover version comparison, content-aware copying and policy wiring. Before publishing, inspect the actual update screen without triggering an unintended installation.

For that inspection, `npm run release:windows -- --defer-install` builds both installers and compact backups but leaves the older installed copy untouched. Inspect the real combined installer's Update page, close the inspection instance, then run `npm run update:windows` to finish the release. Deferring is not completion: verify both detected components afterward. The default release command still patches installed copies automatically.

The desktop template at `src-tauri/windows/installer.nsi.hbs` is derived from Tauri CLI v2.12.1's MIT/Apache-2.0 template with narrow upgrade/downgrade and directory-page customizations. Rebase it against the matching official template when upgrading the CLI; do not replace it with the stock uninstall-first template. Unattended upgrades must pass `/S /UPDATE`. Keep installed-copy patching and compact backups in every release.

## Android releases (v0.25.0 onward)

The android:build command packages the exact shared Vite build into the offline Android application. release:windows runs it after the shared frontend build and refuses a missing/stale APK. The release manifest links the matching version's APK; Windows installers continue offering desktop and browser independently. Android is a separate APK, not a Windows installer component.

Starting at v0.33.5, the permanent release application ID is `com.barbelo.horde.android.recovery`. Earlier Android releases use `com.barbelo.horde.android` and retain their separate installations and saves. The Windows and Android version names match. Android version code is major × 1,000,000 + minor × 1,000 + patch. Later Android updates retain the recovery app ID and certificate and must increase the version code. Supply the private signing folder through `BARBELO_ANDROID_SIGNING_DIR` and verify an independent private backup. Use BARBELO1 export/import for intentional profile transfers.

See [android-port.md](android-port.md) for build requirements, touch/gamepad input and isolated testing. Release hashes bind the APK to its shared HTML and sprite-resolution index. A built APK is not evidence of physical-device performance or marketplace approval.

Before packaging a release, build release/debug APKs from the final frontend and run `npm run android:smoke` (or an equivalent explicitly reviewed device QA receipt). `release:windows` verifies that the successful emulator report hashes match the exact rebuilt APK and shared HTML before publishing it. Insufficient RAM is a test hold, not permission to publish an untested Android port. The workflow does not automatically launch an emulator inside a packaging build.

The user explicitly deferred emulator testing for **v0.25.0** on 2026-10-12, then separately for the installer-only **v0.26.2** on 2026-10-14. For these exact versions only, `release:windows -- --defer-android-qa` permits publication with honest `deferred-by-user`, `passed:false`, empty runtime checks and false emulator/device verification in both manifests. The v0.26.2 exception additionally requires unchanged runtime sources/dependencies against annotated v0.26.1, apart from release-number metadata. Signing verification and native/controller unit tests still run; the APK must be described as runtime-untested. The command refuses deferral on v0.26.3 or later without a new user decision and source-policy update. No failure/missing emulator report is converted into a fabricated success.

## Compact backups and restore

The v0.26.2 correction validates Tauri's actual rendered `installer.nsi` and runs isolated tiny-payload fixtures from it before publication. A single backslash immediately before a Handlebars field escapes that field in Tauri's renderer: the earlier regex-based fixture did not model this, and its namespace overrides hid malformed defaults. Use NSIS product/publisher constants for default roots/keys and the pinned upstream doubled separator before resource fields. Unexpanded fields, stale versions or changed primary identities block publication. Do not bypass a safe occupied-folder refusal by weakening ownership checks.

### Latest-only policy from v0.26.0 (2026-10-14)

New releases keep one current Windows Setup ZIP, signed Android APK, and portable itch.io ZIP under `releases/latest/` and in the account's OneDrive `Releases` folder. Publication uses the account's `OneDrive` environment variable or `BANNER_ONEDRIVE_ROOT` and verifies each copy by SHA-256. Preserve legacy standalone installers.

After the release tag is created, use Python 3.12 to export the developer source once. The destination directory and ownership manifest must be new paths in the owned D release work directory.

~~~powershell
$bannerReleaseVersion = '0.33.7'
$bannerReleaseWork = 'D:/Projects/Banner-Windows-v0.33.7-Work'
$bannerSourceData = Join-Path $bannerReleaseWork 'developer-source'
$bannerSourceManifest = Join-Path $bannerReleaseWork 'source-owned.json'
python scripts/itch-download.py --export-source --repo . --version $bannerReleaseVersion --source-data $bannerSourceData --source-manifest $bannerSourceManifest
~~~

Use that directory for the Setup candidate and copy its three unchanged files into `Source Code Data` in the complete Setup ZIP. Give `scripts/itch-download.py` the same directory through `--source-data` and its ownership manifest through `--source-manifest`. When the complete Setup ZIP is ready, pass `--setup-zip`, `--setup-sha256`, and `--apk-sha256` so the builder checks the paired delivery before publication. It validates the exact tagged Windows and Android source, the source archive SHA-256 in both distributions, and the qualified portable runtime. The operator-only `AGENTS.md` exclusion is recorded in both source receipts.

The current publisher requires the complete Setup ZIP and its `Source Code Data` companion under `releases/.staging/current/installer/` together with the qualified release candidate. Its `source-owned.json` belongs in the staging root. Keep the actual EXE inside the Setup ZIP alongside its source and the signed Android APK.

The portable ZIP root `.itch.toml` launches `game/barbelo-horde.exe`. For a manual download, extract the whole ZIP and run that executable with `game/native-runtime/` beside it. Optional developer source is under `Source Code Data` in both downloads.

Check the extracted launch layout with `butler validate --platform windows --arch amd64 <extracted-directory>`. The `play` action should resolve to `game/barbelo-horde.exe`.

Versioned receipts keep the annotated Git tag, commit, canonical asset hashes and artifact hashes. To rebuild an older version, use a detached worktree from its tag. The publication command rejects replacing latest files with an older version. Existing legacy artifact archives remain in place.

Setup offers Upgrade, Install a separate second copy and Uninstall. Primary save locations and the primary browser origin remain unchanged. A separate copy gets its own registration, shortcuts and storage identity. The matching developer source archive includes tagged Windows and Android code, runtime and authoring assets, tests, licenses and build scripts. Recover Git history from the rolling source-history bundle. Keep private signing material, real saves and build caches separately. Preserve developer folders, user saves, modified files and unrelated files when uninstalling.

From v0.26.1, the path guard reads each reparse object's native filesystem tag without following it. Exact Microsoft CLOUD_0..F placeholders are allowed because they are not name surrogates; symbolic links, junctions and unknown tags remain blocked, including redirected ancestors. A folder named OneDrive or an empty `LinkType` is never sufficient evidence. This fixes shortcut auditing on a genuine OneDrive Desktop without changing cloud settings. See [Microsoft reparse-point tags](https://learn.microsoft.com/en-us/windows/win32/fileio/reparse-point-tags). The real installer fixture also audits a unique nonexistent Desktop shortcut read-only; it never creates or deletes a user shortcut during that check.

`release:windows -- --defer-install` creates one replaceable candidate under `releases/.staging/current/`, not a published download. Inspect and cancel its action and source pages and record hash-bound UI QA. Finish the tests and tag the source. Stage the complete Setup ZIP and matching source companion before running `release:publish`. For an intended local upgrade, extract the full Setup ZIP to D. Use the installer directly, or run `npm run update:windows -- --setup-dir <extracted-folder>` to verify the ZIP and extracted EXE before upgrading the registered primary. `--pc-candidate-only` permits local compilation while Android testing is held, but records a failed/pending runtime gate and cannot publish. Once the exact matching APK passes, `release:windows -- --attach-android-qa` verifies its hashes before attaching that receipt; it does not bypass native/UI/source checks. Source staging and build outputs are disposable, not history.

The native cloud-tag reader explicitly references absolute already loaded .NET framework assemblies. NSIS extracts a native `System.dll` into `$PLUGINSDIR`; Windows PowerShell's default relative compiler references would resolve that plugin as managed code and safely abort preflight. Test the real helper from a plugin-containing working directory with both Windows PowerShell bitnesses before rebuilding an affected candidate. A preflight failure is not a completed installation or a passing installer-page inspection.

The pinned Tauri template now supplies bundle data to the same shared `install-policy.nsh` used by combined setup. Compile the launcher, generate its expected payload manifest, then use `tauri bundle --no-binary-patching`: the normal bundler rewrites a bundle-type marker and would invalidate a precomputed file hash. This game has no in-app Tauri updater and ships only the NSIS type. Verify the launcher hash again after bundling. Current real-fixture coverage includes source opt-in, namespace isolation, reviewed legacy updates, modified-file refusal and hash-safe removal; tests use no production keys or profiles.

Source history is the authoritative backup for code. Git records each version as a commit/tag and shares unchanged objects. The Windows release workflow also maintains one rolling `backups/source-history.bundle`, so committed history and tags can be recovered without keeping a full source folder for every version. Do not create one bundle per version.

Legacy release outputs through v0.25.0 use the older content-addressed artifact store. Files are stored once by SHA-256 under `releases/.objects/`; identical files in different legacy release folders are hard links to the shared object. These legacy restore commands remain available, but new releases do not add full package trees to that store. Rebuild newer releases from their immutable Git tag and compact receipt.

```powershell
npm run backup:compact                 # compact existing release folders
npm run backup:verify                  # verify release manifests and shared files
npm run backup:restore -- v0.4.6       # restore release artifacts under backups/restored/v0.4.6
npm run backup:source -- v0.4.6        # make a detached Git worktree under backups/source-v0.4.6
npm run backup:bundle                  # refresh the one rolling source-history bundle
npm run backup:clone -- backups/recovered-source  # recover a source checkout from the bundle
```

Build from a restored source worktree with `npm ci` followed by `npm run build`. If recovering onto a new machine, run `npm run backup:clone -- <destination>` after bringing the single bundle file there, then check out the desired tag with `git switch --detach v0.4.6`. The compact artifact restore uses shared hard links and is intended for inspection or launching on the same volume; copy it elsewhere only when an independent full copy is needed. `backups/` and `releases/` are generated data and remain outside Git.
