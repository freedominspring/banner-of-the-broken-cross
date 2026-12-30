#!/usr/bin/env python3
"""Build a checked portable Windows itch.io download from a tagged Banner release."""

import argparse
from datetime import datetime, timezone
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import subprocess
import sys
import tomllib
import zipfile


PRODUCT = "Banner of the Broken Cross"
CHUNK_SIZE = 1024 * 1024
LAUNCHER = "barbelo-horde.exe"
RUNTIME_PREFIX = "native-runtime/"
NOTICE_FILE = "COPYRIGHT-AND-SHARING.txt"
DESKTOP_DOCS = {
    NOTICE_FILE, "NOTICE", "LICENSE-CONTENT", "LICENSE-MIT", "LICENSE-APACHE",
    "THIRD_PARTY_LICENSES.txt", "TRADEMARKS.md",
}
RUNTIME_VERSION_FILES = (
    "native-runtime/native-version.json",
    "native-runtime/resources/app/package.json",
    "native-runtime/resources/app/dist/build-version.json",
)
PLAY_ACTION = {"name": "play", "path": f"game/{LAUNCHER}", "platform": "windows"}
ITCH_MANIFEST = '[[actions]]\n' + ''.join(f'{key} = "{value}"\n' for key, value in PLAY_ACTION.items())
SOURCE_LAYOUT = "Source Code Data"
SOURCE_RELEASE = "SOURCE-RELEASE.json"
SOURCE_CONTENTS = "SOURCE-CONTENTS.md"
SOURCE_EXCLUSIONS = {"AGENTS.md"}
SETUP_LAUNCHER = "Banner-of-the-Broken-Cross-Setup-latest.exe"
SETUP_MANIFEST = "release-manifest.json"
REQUIRED_SOURCE_FILES = DESKTOP_DOCS | {
    "VERSION", "README.md", "CHANGELOG.md", "index.html", "package.json", "package-lock.json",
    "tsconfig.json", "vite.config.ts", "src/main.ts",
    "android/app/build.gradle", "android/app/src/main/AndroidManifest.xml", "android/settings.gradle",
    "desktop-native/main.cjs", "src-tauri/Cargo.toml", "src-tauri/Cargo.lock",
    "scripts/android-build.mjs", "scripts/windows-pc-build.mjs",
    "assets/sprites/manifest.json", "assets/audio/audio-manifest.json",
}
PRIVATE_COMPONENTS = {
    ".git", ".gradle", ".toolchains", "backups", "build", "conversations", "dist",
    "node_modules", "releases", "saves", "target",
}
PRIVATE_NAMES = {"local.properties", "credentials.json", "secrets.properties", ".env"}
PRIVATE_SUFFIXES = {".aab", ".apk", ".dll", ".exe", ".jks", ".key", ".keystore", ".log", ".p12", ".pem", ".pfx", ".sav", ".save", ".zip"}
TEXT_SUFFIXES = {
    ".cjs", ".cpp", ".cs", ".css", ".csv", ".gradle", ".h", ".hbs", ".html", ".java",
    ".js", ".json", ".jsonl", ".md", ".mjs", ".nsh", ".nsi", ".properties", ".ps1", ".py",
    ".rs", ".sh", ".svg", ".toml", ".ts", ".txt", ".xml", ".yaml", ".yml",
}
PRIVATE_MARKER = re.compile(
    rb"-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----"
    rb"|\b(?:gh[pousr]_[A-Za-z0-9]{32,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[A-Z0-9]{16})\b"
)
WINDOWS_RESERVED = re.compile(r"^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)", re.IGNORECASE)


def git_command(git, *args):
    return [git, "-c", "core.autocrlf=false", *args]


def git_read(git, repo, *args):
    return subprocess.check_output(git_command(git, *args), cwd=repo)


def relative_parts(path):
    parts = path.split("/")
    if any(
        not part or part in {".", ".."} or part[-1] in ". "
        or WINDOWS_RESERVED.match(part)
        or any(character in '<>:"\\|?*' or ord(character) < 32 for character in part)
        for part in parts
    ):
        raise ValueError(f"Unsafe Windows archive path {path!r}")
    return parts


def checked_input(path, *, directory=False):
    info = path.lstat()
    expected = stat.S_ISDIR if directory else stat.S_ISREG
    if not expected(info.st_mode) or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
        raise ValueError(f"Expected a regular, unlinked input: {path}")
    return info


def desktop_entries(manifest_bytes, expected_hash):
    if not re.fullmatch(r"[0-9a-f]{64}", expected_hash):
        raise ValueError("Desktop manifest SHA-256 must be 64 hexadecimal digits")
    if hashlib.sha256(manifest_bytes).hexdigest() != expected_hash:
        raise ValueError("Desktop ownership manifest does not match its qualified SHA-256")
    manifest = json.loads(manifest_bytes)
    if not isinstance(manifest, dict) or type(manifest.get("format")) is not int or manifest["format"] != 1 or not isinstance(manifest.get("files"), list):
        raise ValueError("Expected a format-1 Windows desktop ownership manifest")
    entries = {}
    casefolded = set()
    for item in manifest["files"]:
        if not isinstance(item, dict):
            raise ValueError("Invalid desktop ownership entry")
        name, size, sha = item.get("path"), item.get("size"), item.get("sha256")
        if not isinstance(name, str) or type(size) is not int or size < 0 or not isinstance(sha, str) or not re.fullmatch(r"[0-9a-f]{64}", sha):
            raise ValueError("Invalid desktop ownership entry")
        relative_parts(name)
        if name.casefold() in casefolded:
            raise ValueError(f"Case-insensitive duplicate desktop path: {name}")
        casefolded.add(name.casefold())
        if name not in (DESKTOP_DOCS | {LAUNCHER}) and not name.startswith(RUNTIME_PREFIX):
            raise ValueError(f"Unexpected portable desktop path: {name}")
        filename = PurePosixPath(name).name.lower()
        if filename.endswith(".exe") and re.search(r"^unins|setup|installer", filename):
            raise ValueError(f"Installer executable in the portable desktop payload: {name}")
        entries[name] = (size, sha)
    required = DESKTOP_DOCS | {
        LAUNCHER, "native-runtime/broken-cross-native.exe", "native-runtime/resources/app/dist/index.html",
        *RUNTIME_VERSION_FILES,
    }
    if missing := required - entries.keys():
        raise ValueError("The desktop manifest is missing portable files: " + ", ".join(sorted(missing)))
    return entries


def check_runtime_members(runtime, entries):
    def walk(parent):
        for path in parent.iterdir():
            info = path.lstat()
            if stat.S_ISDIR(info.st_mode):
                checked_input(path, directory=True)
                yield from walk(path)
            else:
                checked_input(path)
                yield RUNTIME_PREFIX + path.relative_to(runtime).as_posix()

    checked_input(runtime, directory=True)
    expected = {path for path in entries if path.startswith(RUNTIME_PREFIX)}
    found = set(walk(runtime))
    if found != expected:
        missing, extra = sorted(expected - found), sorted(found - expected)
        raise ValueError(f"Runtime files differ from the ownership manifest (missing: {missing[:4]}, extra: {extra[:4]})")


def source_path(path):
    parts = relative_parts(path)
    name = parts[-1].lower()
    if (
        PRIVATE_COMPONENTS.intersection(part.lower() for part in parts)
        or name in PRIVATE_NAMES or name.startswith(".env.")
        or PurePosixPath(name).suffix in PRIVATE_SUFFIXES
    ):
        raise ValueError(f"Private or generated source path: {path}")
    return parts


def tracked_source(git, repo, commit, excluded):
    expected = {}
    casefolded = {SOURCE_RELEASE.casefold()}
    raw = git_read(git, repo, "ls-tree", "-r", "-z", "--full-tree", commit)
    for record in raw.split(b"\x00"):
        if not record:
            continue
        meta, name = record.split(b"\t", 1)
        path = name.decode("utf-8")
        mode, kind, object_id = meta.decode("ascii").split()
        if path in excluded:
            excluded.remove(path)
            continue
        source_path(path)
        if kind != "blob" or mode not in {"100644", "100755"}:
            raise ValueError(f"Release source must be a regular tracked file: {path}")
        if path.casefold() in casefolded:
            raise ValueError(f"Case-insensitive duplicate source path: {path}")
        casefolded.add(path.casefold())
        expected[path] = object_id
    if excluded:
        raise ValueError("Source exclusion names a file absent from the release tag")
    if missing := REQUIRED_SOURCE_FILES - expected.keys():
        raise ValueError("Tagged source is missing required files: " + ", ".join(sorted(missing)))
    return expected


def zip_members(archive, directories=()):
    seen = set()
    files = {}
    for info in archive.infolist():
        path = info.filename.removesuffix("/") if info.is_dir() else info.filename
        relative_parts(path)
        if info.orig_filename != info.filename or path.casefold() in seen:
            raise ValueError(f"Unsafe or duplicate ZIP path: {path}")
        seen.add(path.casefold())
        posix_type = stat.S_IFMT(info.external_attr >> 16) if info.create_system == 3 else 0
        expected_type = stat.S_IFDIR if info.is_dir() else stat.S_IFREG
        if posix_type not in {0, expected_type} or info.external_attr & stat.FILE_ATTRIBUTE_REPARSE_POINT:
            raise ValueError(f"Linked or special ZIP member: {path}")
        if info.is_dir():
            if path not in directories or info.file_size != 0:
                raise ValueError(f"Unexpected ZIP directory: {path}")
        else:
            files[path] = info
    return files


def zip_entry(path, timestamp, size, mode, compression=zipfile.ZIP_DEFLATED):
    item = zipfile.ZipInfo(path, timestamp)
    item.create_system = 3
    item.external_attr = (stat.S_IFREG | mode) << 16
    item.compress_type = compression
    item.file_size = size
    return item


def stream_file(source, digest, destination=None, privacy_check=False):
    size = 0
    carry = b""
    while data := source.read(CHUNK_SIZE):
        if privacy_check:
            sample = carry + data
            if PRIVATE_MARKER.search(sample):
                raise ValueError("Private key or credential in public source")
            carry = sample[-256:]
        digest.update(data)
        if destination is not None:
            destination.write(data)
        size += len(data)
    return size


def source_metadata(data, provenance):
    if PRIVATE_MARKER.search(data):
        raise ValueError("Private material in source release metadata")
    metadata = json.loads(data)
    if not isinstance(metadata, dict) or any(metadata.get(key) != value for key, value in provenance.items()):
        raise ValueError("Source release metadata does not match the annotated tag or both platforms")
    excluded = metadata.get("excludedTrackedFiles", [])
    if not isinstance(excluded, list) or excluded not in ([], sorted(SOURCE_EXCLUSIONS)):
        raise ValueError("Unexpected source exclusion")
    return metadata, excluded


def verify_source_archive(path, git, repo, commit, provenance, excluded, tracked_count):
    expected = tracked_source(git, repo, commit, set(excluded))
    if type(tracked_count) is not int or tracked_count != len(expected):
        raise ValueError("Source receipt tracked-file count differs from the annotated tag")
    directories = {parent.as_posix() for file in expected for parent in PurePosixPath(file).parents if parent != PurePosixPath(".")}
    algorithm = git_read(git, repo, "rev-parse", "--show-object-format").decode("ascii").strip()
    uncompressed_size = 0
    with zipfile.ZipFile(path) as archive:
        members = zip_members(archive, directories)
        if members.keys() != expected.keys() | {SOURCE_RELEASE}:
            missing = sorted(expected.keys() - members.keys())[:4]
            extra = sorted(members.keys() - expected.keys() - {SOURCE_RELEASE})[:4]
            raise ValueError(f"Complete source ZIP differs from the annotated tag (missing: {missing}, extra: {extra})")
        _, archive_excluded = source_metadata(archive.read(SOURCE_RELEASE), provenance)
        if excluded != archive_excluded:
            raise ValueError("Source exclusion metadata differs inside the archive")
        for name, object_id in expected.items():
            info = members[name]
            digest = hashlib.new(algorithm)
            digest.update(f"blob {info.file_size}\x00".encode("ascii"))
            is_text = PurePosixPath(name).suffix.lower() in TEXT_SUFFIXES or name.startswith(".githooks/")
            try:
                with archive.open(info) as member:
                    size = stream_file(member, digest, privacy_check=is_text)
            except ValueError as error:
                raise ValueError(f"{name}: {error}") from error
            if size != info.file_size or digest.hexdigest() != object_id:
                raise ValueError(f"Source ZIP content differs from the tagged file: {name}")
            uncompressed_size += size
    return len(expected), uncompressed_size


def read_source_companion(source_dir, manifest_path, git, repo, provenance):
    checked_input(source_dir, directory=True)
    checked_input(manifest_path)
    manifest_bytes = manifest_path.read_bytes()
    manifest = json.loads(manifest_bytes)
    manifest_hash = hashlib.sha256(manifest_bytes).hexdigest()
    archive_name = f"Banner-of-the-Broken-Cross-Windows-Source-v{provenance['version']}.zip"
    required = {archive_name, SOURCE_RELEASE, SOURCE_CONTENTS}
    if not isinstance(manifest, dict) or type(manifest.get("format")) is not int or manifest["format"] != 1:
        raise ValueError("Expected a format-1 Setup source ownership manifest")
    rows = manifest.get("files")
    if not isinstance(rows, list) or any(not isinstance(row, dict) for row in rows):
        raise ValueError("Invalid Setup source ownership entries")
    entries = {}
    for row in rows:
        name, size, sha = row.get("path"), row.get("size"), row.get("sha256")
        if (
            not isinstance(name, str) or name not in required or name in entries
            or type(size) is not int or size <= 0 or not isinstance(sha, str)
            or not re.fullmatch(r"[0-9a-f]{64}", sha)
        ):
            raise ValueError("Invalid or duplicate Setup source ownership entry")
        info = checked_input(source_dir / name)
        if info.st_size != size:
            raise ValueError(f"Setup source companion size differs from its manifest: {name}")
        entries[name] = (size, sha)
    if entries.keys() != required or {p.name for p in source_dir.iterdir()} != required:
        raise ValueError("Expected the same complete ZIP and two metadata files used by Setup")
    sidecars = {}
    for name in (SOURCE_RELEASE, SOURCE_CONTENTS):
        data = (source_dir / name).read_bytes()
        size, sha = entries[name]
        if len(data) != size or hashlib.sha256(data).hexdigest() != sha:
            raise ValueError(f"Setup source companion hash differs from its manifest: {name}")
        if PRIVATE_MARKER.search(data):
            raise ValueError(f"Private material in public source companion: {name}")
        sidecars[name] = data
    metadata, excluded = source_metadata(sidecars[SOURCE_RELEASE], provenance)
    release = metadata["archive"]
    size, sha = entries[archive_name]
    if (
        not isinstance(release, dict) or release.get("file") != archive_name or type(release.get("bytes")) is not int
        or release["bytes"] != size or release.get("sha256") != sha or release.get("exportMetadataIncluded") is not True
        or metadata.get("privateKeysIncluded") is not False or metadata.get("realSavesIncluded") is not False
    ):
        raise ValueError("Source release receipt differs from the Setup archive or lacks exclusion assurances")
    count, uncompressed = verify_source_archive(
        source_dir / archive_name, git, repo, provenance["sourceCommit"], provenance, excluded, release.get("trackedFiles")
    )
    return entries, sidecars, {
        "file": archive_name, "bytes": size, "sha256": sha, "trackedFiles": count,
        "trackedBytes": uncompressed, "setupSourceManifestSha256": manifest_hash,
    }


def add_source_companion(archive, source_dir, entries, sidecars, timestamp):
    for name, (size, sha) in sorted(entries.items()):
        entry = zip_entry(f"{SOURCE_LAYOUT}/{name}", timestamp, size, 0o644, zipfile.ZIP_STORED)
        source = io.BytesIO(sidecars[name]) if name in sidecars else (source_dir / name).open("rb")
        digest = hashlib.sha256()
        with source, archive.open(entry, "w") as destination:
            actual_size = stream_file(source, digest, destination)
        if actual_size != size or digest.hexdigest() != sha:
            raise ValueError(f"Setup source companion hash differs from its manifest: {name}")


def verify_setup_zip(path, setup_sha, apk_sha, source_entries, provenance):
    checked_input(path)
    if any(not re.fullmatch(r"[0-9a-f]{64}", sha) for sha in (setup_sha, apk_sha)):
        raise ValueError("Expected qualified Setup EXE and Android APK SHA-256 hashes")
    apk = f"Android/banner-of-the-broken-cross-v{provenance['version']}.apk"
    source = {f"{SOURCE_LAYOUT}/{name}": pair for name, pair in source_entries.items()}
    roles = {SETUP_LAUNCHER: setup_sha, apk: apk_sha}
    with path.open("rb") as handle:
        with zipfile.ZipFile(handle) as archive:
            members = zip_members(archive)
            release = json.loads(archive.read(SETUP_MANIFEST))
            if not isinstance(release, dict) or any(
                release.get(key) != provenance[key] for key in ("product", "version", "sourceTag", "sourceCommit")
            ):
                raise ValueError("Setup delivery manifest does not match the annotated release")
            files = release.get("files")
            if not isinstance(files, dict) or not (source.keys() | roles.keys() | {"canonical-assets.json"}) <= files.keys():
                raise ValueError("Setup ZIP is missing its qualified installer, APK, complete source or asset manifest")
            if (members.keys() - {"README.txt", SETUP_MANIFEST}) != (files.keys() - {"README.txt"}) or "README.txt" not in members:
                raise ValueError("Setup ZIP files differ from the delivery manifest")
            for name, info in members.items():
                if name == SETUP_MANIFEST:
                    continue
                with archive.open(info) as member:
                    actual = (info.file_size, hashlib.file_digest(member, "sha256").hexdigest())
                if name == "README.txt" and name not in files:
                    continue
                row = files[name]
                if not isinstance(row, dict) or type(row.get("bytes")) is not int or actual != (row["bytes"], row.get("sha256")):
                    raise ValueError(f"Setup delivery SHA-256 or length mismatch: {name}")
                if name in roles and actual[1] != roles[name]:
                    raise ValueError(f"Setup delivery does not contain the qualified binary: {name}")
                if name in source and actual != source[name]:
                    raise ValueError(f"Setup and itch source companion differ: {name}")
        handle.seek(0)
        return {"bytes": os.fstat(handle.fileno()).st_size, "sha256": hashlib.file_digest(handle, "sha256").hexdigest()}


def text_entry(archive, name, content, timestamp):
    data = content.encode("utf-8")
    archive.writestr(zip_entry(name, timestamp, len(data), 0o644), data)


def add_desktop(archive, launcher, runtime, docs, entries, timestamp):
    for name, (size, sha) in sorted(entries.items()):
        mode = 0o755 if name.endswith(".exe") else 0o644
        entry = zip_entry("game/" + name, timestamp, size, mode)
        if name in docs:
            source = io.BytesIO(docs[name])
        else:
            file = launcher if name == LAUNCHER else runtime.joinpath(*relative_parts(name)[1:])
            checked_input(file)
            source = file.open("rb")
        digest = hashlib.sha256()
        with source, archive.open(entry, "w") as destination:
            written = stream_file(source, digest, destination)
        if written != size or digest.hexdigest() != sha:
            raise ValueError(f"Desktop payload does not match the ownership manifest: {name}")


def add_docs(archive, version, tag, commit, docs, desktop, source, timestamp):
    text_entry(archive, "README.txt", f"""{PRODUCT} v{version}
Windows public alpha

In the itch app, install this download and choose Launch to start the game.
For a manual download, extract the entire ZIP and run game/{LAUNCHER}.
Keep the native-runtime folder next to the game executable.
The separate Windows Setup ZIP offers the local Browser Version and
managed Desktop Version installations.

The Source Code Data folder contains the same developer source archive
and notices as the Windows Setup ZIP. It includes Windows and Android
source, build inputs and assets. Source is optional for playing.
To build, extract the source ZIP into a development directory and read its
README.md and the accompanying SOURCE-CONTENTS.md.

Release tag {tag}
Source commit {commit}
Desktop ownership manifest SHA-256 {desktop['manifestSha256']}
Matching source archive SHA-256 {source['sha256']}
See {NOTICE_FILE} for redistribution terms.
""", timestamp)
    notice = docs[NOTICE_FILE]
    archive.writestr(zip_entry(NOTICE_FILE, timestamp, len(notice), 0o644), notice)
    text_entry(archive, ".itch.toml", ITCH_MANIFEST, timestamp)


def validate_zip(handle, version, source_entries, entries, docs):
    handle.flush()
    handle.seek(0)
    extras = {"README.txt", NOTICE_FILE, ".itch.toml"}
    game = {"game/" + name: entry for name, entry in entries.items()}
    source = {f"{SOURCE_LAYOUT}/{name}": entry for name, entry in source_entries.items()}
    expected_files = game | source
    wanted = extras | expected_files.keys()
    with zipfile.ZipFile(handle) as archive:
        members = zip_members(archive)
        if members.keys() != wanted:
            raise ValueError("ZIP paths differ from the portable desktop and Setup source manifests")
        for name, info in members.items():
            # Consuming each member verifies its CRC and hashes the checked
            # desktop and source bytes without decompressing them twice.
            with archive.open(info) as member:
                expected = expected_files.get(name)
                actual = (info.file_size, hashlib.file_digest(member, "sha256").hexdigest())
                if expected is not None and actual != expected:
                    label = "Desktop content" if name in game else "Setup source companion"
                    raise ValueError(f"{label} hash differs inside ZIP: {name}")
        if tomllib.loads(archive.read(".itch.toml").decode("utf-8")) != {"actions": [PLAY_ACTION]} or PLAY_ACTION["path"] not in game:
            raise ValueError("The itch Play action does not resolve to the portable game launcher")
        for name in (NOTICE_FILE, "game/" + NOTICE_FILE):
            if archive.read(name) != docs[NOTICE_FILE]:
                raise ValueError(f"Copyright notice differs from the tagged canonical notice: {name}")
        for name in RUNTIME_VERSION_FILES:
            if json.loads(archive.read("game/" + name))["version"] != version:
                raise ValueError(f"Runtime version differs from the annotated release tag: {name}")


def release_identity(git, repo, version):
    if not re.fullmatch(r"(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}", version):
        raise ValueError("Version must be a release number in MAJOR.MINOR.PATCH format")
    tag = "v" + version
    reference = "refs/tags/" + tag
    tag_object = git_read(git, repo, "rev-parse", "--verify", reference + "^{tag}").decode("ascii").strip()
    commit = git_read(git, repo, "rev-parse", "--verify", reference + "^{commit}").decode("ascii").strip()
    when = int(git_read(git, repo, "show", "-s", "--format=%ct", commit))
    published = datetime.fromtimestamp(when, timezone.utc)
    timestamp = (max(published.year, 1980), published.month, published.day, published.hour, published.minute, published.second)
    if git_read(git, repo, "show", commit + ":VERSION").decode("utf-8").strip() != version:
        raise ValueError("Tag and tracked VERSION differ")
    for path in ("package.json", "package-lock.json"):
        if json.loads(git_read(git, repo, "show", commit + ":" + path))["version"] != version:
            raise ValueError(f"Tag and tracked version differ in {path}")

    return {
        "product": PRODUCT, "version": version, "sourceTag": tag, "sourceCommit": commit,
        "tagObject": tag_object, "platforms": ["Windows", "Android"],
    }, timestamp


def export_source(git, repo, version, directory, manifest_path):
    identity, timestamp = release_identity(git, repo, version)
    excluded = sorted(SOURCE_EXCLUSIONS)
    commit = identity["sourceCommit"]
    expected = tracked_source(git, repo, commit, set(excluded))
    checked_input(directory.parent, directory=True)
    checked_input(manifest_path.parent, directory=True)
    if manifest_path.parent.resolve() == directory.resolve():
        raise ValueError("Keep the source ownership manifest beside the companion directory")
    if manifest_path.exists() or manifest_path.is_symlink():
        raise FileExistsError(f"Refusing to overwrite {manifest_path}")
    directory.mkdir()
    files_written = []
    try:
        archive_path = directory / f"Banner-of-the-Broken-Cross-Windows-Source-v{version}.zip"
        with archive_path.open("xb") as stream:
            files_written.append(archive_path)
            subprocess.run(
                git_command(git, "archive", "--format=zip", "-1", commit, "--", ".", *(f":(exclude){path}" for path in excluded)),
                cwd=repo, stdout=stream, check=True,
            )
        metadata = {**identity, "excludedTrackedFiles": excluded}
        with zipfile.ZipFile(archive_path, "a", allowZip64=True) as zip_file:
            text_entry(zip_file, SOURCE_RELEASE, json.dumps(metadata, indent=2) + "\n", timestamp)
        count, _ = verify_source_archive(archive_path, git, repo, commit, identity, excluded, len(expected))
        archive_size = archive_path.stat().st_size
        with archive_path.open("rb") as stream:
            archive_sha = hashlib.file_digest(stream, "sha256").hexdigest()
        receipt = {
            **metadata,
            "archive": {
                "file": archive_path.name, "bytes": archive_size, "sha256": archive_sha,
                "trackedFiles": count, "exportMetadataIncluded": True,
            },
            "privateKeysIncluded": False,
            "realSavesIncluded": False,
        }
        sidecars = {
            SOURCE_RELEASE: json.dumps(receipt, indent=2) + "\n",
            SOURCE_CONTENTS: f"""# {PRODUCT} source v{version}

The Windows Setup and itch.io ZIPs carry the same developer archive.
Extract it into a development folder. See README.md, docs/pc-release.md, and
docs/android-port.md for the shared game, platform wrappers and build tools.
The archive includes the tagged implementation, runtime and authoring assets,
tests, licenses and build scripts. The release receipt lists the operator-only
file held outside the developer archive. Keep private signing credentials,
saves, Git history and generated outputs separate.
""",
        }
        entries = [{"path": archive_path.name, "size": archive_size, "sha256": archive_sha}]
        for name, content in sidecars.items():
            path = directory / name
            data = content.encode("utf-8")
            with path.open("xb") as stream:
                files_written.append(path)
                stream.write(data)
            entries.append({"path": name, "size": len(data), "sha256": hashlib.sha256(data).hexdigest()})
        with manifest_path.open("x", encoding="utf-8", newline="\n") as stream:
            files_written.append(manifest_path)
            json.dump({"format": 1, "files": entries}, stream, indent=2)
            stream.write("\n")
    except BaseException:
        for path in reversed(files_written):
            path.unlink(missing_ok=True)
        directory.rmdir()
        raise
    return {"passed": True, "directory": str(directory), "manifest": str(manifest_path), **receipt}


def build(args):
    version = args.version
    repo = args.repo.resolve(strict=True)
    provenance, timestamp = release_identity(args.git, repo, version)
    tag, tag_object, commit = (provenance[key] for key in ("sourceTag", "tagObject", "sourceCommit"))
    launcher, runtime, manifest_file = args.launcher.absolute(), args.runtime.absolute(), args.desktop_manifest.absolute()
    output = args.output.absolute()
    if launcher.name != LAUNCHER:
        raise ValueError(f"The launcher input must be named {LAUNCHER}")
    checked_input(launcher)
    checked_input(manifest_file)
    manifest_hash = args.desktop_manifest_sha256.lower()
    entries = desktop_entries(manifest_file.read_bytes(), manifest_hash)
    check_runtime_members(runtime, entries)
    if output.suffix.lower() != ".zip" or not output.parent.is_dir():
        raise ValueError("Output must be a fresh .zip in an existing directory")
    if output.exists() or output.is_symlink():
        raise FileExistsError(f"Refusing to overwrite {output}")
    source_dir = args.source_data.absolute()
    source_entries, sidecars, source = read_source_companion(
        source_dir, args.source_manifest.absolute(), args.git, repo, provenance
    )
    setup_companion = (args.setup_zip, args.setup_sha256, args.apk_sha256)
    if any(setup_companion) and not all(setup_companion):
        raise ValueError("Setup delivery verification requires the ZIP and both qualified binary hashes")
    setup_proof = verify_setup_zip(
        args.setup_zip.absolute(), args.setup_sha256, args.apk_sha256, source_entries, provenance
    ) if args.setup_zip is not None else None
    docs = {name: git_read(args.git, repo, "show", f"{commit}:{name}") for name in DESKTOP_DOCS}
    launcher_size, launcher_sha = entries[LAUNCHER]
    desktop = {
        "manifestSha256": manifest_hash, "files": len(entries), "bytes": sum(size for size, _ in entries.values()),
        "launcher": {"file": PLAY_ACTION["path"], "bytes": launcher_size, "sha256": launcher_sha},
    }
    created = None
    try:
        with output.open("x+b") as handle:
            created = os.fstat(handle.fileno())
            with zipfile.ZipFile(handle, "w", allowZip64=True) as archive:
                add_desktop(archive, launcher, runtime, docs, entries, timestamp)
                add_source_companion(archive, source_dir, source_entries, sidecars, timestamp)
                add_docs(archive, version, tag, commit, docs, desktop, source, timestamp)
            validate_zip(handle, version, source_entries, entries, docs)
            size = os.fstat(handle.fileno()).st_size
            handle.seek(0)
            archive_hash = hashlib.file_digest(handle, "sha256").hexdigest()
    except BaseException:
        if created is not None and output.exists():
            current = output.stat(follow_symlinks=False)
            if os.path.samestat(current, created):
                output.unlink()
        raise

    return {
        "passed": True, "version": version, "tag": tag, "tagObject": tag_object,
        "commit": commit, "output": str(output), "bytes": size, "sha256": archive_hash,
        "layout": "windows-portable", "desktop": desktop, "launchAction": PLAY_ACTION,
        "sourceFiles": source["trackedFiles"], "sourceBytes": source["trackedBytes"], "source": source,
        "setupZip": setup_proof, "zipCrcVerified": True, "desktopHashesVerified": True,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, required=True)
    parser.add_argument("--version", required=True)
    parser.add_argument("--export-source", action="store_true", help="Export the tagged source companion once for both downloads")
    parser.add_argument("--launcher", type=Path)
    parser.add_argument("--runtime", type=Path)
    parser.add_argument("--desktop-manifest", type=Path)
    parser.add_argument("--desktop-manifest-sha256")
    parser.add_argument("--source-data", type=Path, required=True, help="Setup's Source Code Data companion directory")
    parser.add_argument("--source-manifest", type=Path, required=True, help="Setup's source-owned.json")
    parser.add_argument("--setup-zip", type=Path, help="Verify the complete Setup ZIP carries these same source bytes")
    parser.add_argument("--setup-sha256", help="Expected SHA-256 of the qualified Setup EXE inside the ZIP")
    parser.add_argument("--apk-sha256", help="Expected SHA-256 of the qualified APK inside the Setup ZIP")
    parser.add_argument("--output", type=Path)
    parser.add_argument("--git", default="git")
    args = parser.parse_args()
    try:
        if args.export_source:
            result = export_source(
                args.git, args.repo.resolve(strict=True), args.version,
                args.source_data.absolute(), args.source_manifest.absolute(),
            )
        else:
            if any(getattr(args, option) is None for option in
                   ("launcher", "runtime", "desktop_manifest", "desktop_manifest_sha256", "output")):
                parser.error("portable packaging requires --launcher, --runtime, --desktop-manifest, --desktop-manifest-sha256, and --output")
            result = build(args)
        print(json.dumps(result, separators=(",", ":")))
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError, zipfile.BadZipFile) as error:
        print(f"itch-download: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
