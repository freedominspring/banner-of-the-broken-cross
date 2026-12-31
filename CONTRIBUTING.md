# Contributing to Banner of the Broken Cross

Run the shared game in a browser first. A gameplay change in TypeScript usually reaches both Windows and Android. Native builds are useful for checking input, file access, graphics presentation and device life cycle.

[Code map and debugging](docs/development.md) · [Windows](docs/windows-development.md) · [Android](docs/android-development.md) · [Coding agent checklist](docs/agent-guide.md) · [Patch history](CHANGELOG.md)

## First run

Install Git with Git LFS, Node.js 24 with npm, and a browser with WebGL2. Use a short, writable checkout path. The optional editable Blender library alone is 757,540,679 bytes. Keep space for the rest of the assets, dependencies and generated game.

```sh
git clone https://github.com/freedominspring/banner-of-the-broken-cross.git
cd banner-of-the-broken-cross
git lfs pull
npm ci
npm run test:public
npm run dev
```

Open the local URL printed by Vite. Use a disposable browser profile so your test progress stays separate. Check that the title loads, then try `/?autoplay&god&nointro&seed=7` for a reproducible Horde session. Stop the dev server with Ctrl+C. Use `/?hub&seed=7` to explore the Archive. Leave those shortcuts off for a normal first launch.

- **From the Windows source ZIP**, extract the complete archive to a new folder and start at `npm ci` beside `package.json`. This copy includes the expanded Blender file and its `SOURCE-RELEASE.json`. Use a Git clone for changes that need history.
- **From GitHub's automatic source ZIP**, the Blender file may be a small LFS pointer. Use a clone with LFS or the bundled Windows source for editing that asset.
- **Existing clone**, check `git status --short` first. `npm ci` replaces the installed dependency tree. Its prepare script configures this repository's `.githooks`. Check any existing custom hooks before installation. Keep the lockfile.

## What to verify

| Goal | Command from the root | Evidence |
| --- | --- | --- |
| Confirm version files agree | `npm run version:check` | Shared version and latest changelog heading match |
| Portable regression pass | `npm run test:public` | Six focused test files covering combat, saves, sprites, routing, voice and terrain |
| Strict TypeScript | `npx tsc --noEmit` | No type errors in source or tests |
| One suite, for example | `npm test -- --no-file-parallelism tests/horde-pursuit.test.ts` | Deterministic routing assertions |
| Production web payload | `npm run build` | Version, sprite and voice checks, TypeScript and Vite output in `dist/` |
| Run that payload | `npm run preview` | The production menu and a playable scene in a fresh browser profile |

Install FFmpeg and FFprobe on PATH before a production build. The voice validator also accepts `BBC_VOICE_FFMPEG` and `BBC_VOICE_FFPROBE` pointing to the two executables. The complete sprite and recording checks can take substantially longer than the focused tests. Keep `dist/` disposable. Never place authored files there.

For an expanded run use `npm test -- --no-file-parallelism --maxWorkers=1`. Some browser suites require Playwright Chromium or Microsoft Edge. Run `npx playwright install chromium` if a test specifically needs the Playwright browser. The extended suite includes provenance checks. The public history begins at v0.33.13. The model archive, book-cover sprite and Christian heavy repair checks reference v0.14.0, v0.23.0/v0.23.1 and v0.25.0 respectively. A source ZIP also lacks Git HEAD for sprite comparisons. Record unavailable checks explicitly. Preserve the original expected hashes and historical references.

## Make a change

1. Start from the intended branch or release and record `git rev-parse HEAD`. Create a branch for one coherent change. Read the [agent checklist](docs/agent-guide.md) for the relevant tests and constraints.
2. Reproduce the issue with a fixed seed or synthetic save. Add a regression test and implement the change in the shared layer where possible. For a cross-platform issue, list the checks performed on each platform.
3. Coordinate the next number with the maintainer. This repository uses one versioned commit per release. After the change is ready, run `npm run version:bump -- patch "Short change summary"` once, choosing minor or major if agreed. Expand the new [changelog](CHANGELOG.md) section with impact, compatibility and test notes. Run the checks again on the versioned tree.
4. Stage the intended sources, tests, notes and synchronized version files. Review `git diff --cached --check` and `git diff --cached --stat`. The hook checks the staged version. Start the commit subject with `v` followed by the exact new version, a colon, a space and a description. The post-commit hook creates an annotated local tag. Check it with `git show --no-patch` and `git tag --points-at HEAD`.
5. Open a pull request with a short reproduction, actual test results and any untested hardware or migrations. Keep public tag publication and official signing with the release maintainer. Never move an existing tag.

## Sharing

See [copyright and sharing](COPYRIGHT-AND-SHARING.txt), [content terms](LICENSE-CONTENT), [third-party notices](THIRD_PARTY_LICENSES.txt) and [trademarks](TRADEMARKS.md). Retain notices and attribution. Keep saved games, user identifiers, crash dumps, credentials, local machine paths, signing files and unreviewed media metadata out of changes, screenshots and public reports.
