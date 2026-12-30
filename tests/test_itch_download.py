import hashlib
import io
import json
from pathlib import Path
import runpy
import subprocess
from tempfile import TemporaryDirectory
import tomllib
from types import SimpleNamespace
import unittest
import zipfile


SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"
ITCH = runpy.run_path(str(SCRIPTS / "itch-download.py"))
VERSION = "1.2.3"
NOTICE = ITCH["NOTICE_FILE"]


class PortableItchZip(unittest.TestCase):
    def setUp(self):
        work = self.enterContext(TemporaryDirectory())
        self.repo = Path(work) / "repo"
        self.repo.mkdir()
        self.git("init", "-q")
        required = ITCH["REQUIRED_SOURCE_FILES"] | {
            "AGENTS.md", "art-source/fixture.png", "docs/build.md", "tests/fixture.test.ts",
            "scripts/fixture.mjs", "tools/fixture.py",
        }
        for name in required:
            self.put(self.repo, name, f"Fixture {name}\n".encode())
        self.put(self.repo, "VERSION", (VERSION + "\n").encode())
        for name in ("package.json", "package-lock.json"):
            self.put(self.repo, name, json.dumps({"version": VERSION}).encode())
        self.git("add", ".")
        self.git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.test", "commit", "-q", "-m", "Synthetic portable fixture")
        self.git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.test", "tag", "-a", "v" + VERSION, "-m", "Fixture release")

        self.provenance = {
            "product": ITCH["PRODUCT"], "version": VERSION, "sourceTag": "v" + VERSION,
            "sourceCommit": self.git("rev-parse", "HEAD").decode().strip(),
            "tagObject": self.git("rev-parse", "v" + VERSION + "^{tag}").decode().strip(),
            "platforms": ["Windows", "Android"],
        }
        self.stage = Path(work) / "stage"
        self.runtime = self.stage / "native-runtime"
        self.launcher = self.put(self.stage, "barbelo-horde.exe", b"MZ launcher fixture")
        self.put(self.runtime, "broken-cross-native.exe", b"MZ engine fixture")
        self.put(self.runtime, "resources/app/dist/index.html", b"<title>Portable fixture</title>")
        for name in ITCH["RUNTIME_VERSION_FILES"]:
            self.put(self.stage, name, json.dumps({"version": VERSION}).encode())
        self.docs = {name: (self.repo / name).read_bytes() for name in ITCH["DESKTOP_DOCS"]}
        self.contents = {
            self.launcher.name: self.launcher.read_bytes(),
            **{path.relative_to(self.stage).as_posix(): path.read_bytes() for path in self.runtime.rglob("*") if path.is_file()},
            **self.docs,
        }
        self.args = SimpleNamespace(
            git="git", repo=self.repo, version=VERSION, launcher=self.launcher, runtime=self.runtime,
            desktop_manifest=self.stage / "desktop-owned.json", output=self.stage / "Banner-of-the-Broken-Cross-Itch-Windows-latest.zip",
            source_data=self.stage / ITCH["SOURCE_LAYOUT"], source_manifest=self.stage / "source-owned.json",
            setup_zip=self.stage / "Setup.zip", setup_sha256=None, apk_sha256=None,
        )
        self.args.source_data.mkdir()
        self.write_manifest()
        self.write_source()
        self.write_setup()

    def git(self, *args):
        return subprocess.check_output(["git", "-c", "core.autocrlf=false", *args], cwd=self.repo)

    @staticmethod
    def put(root, name, bytes_):
        file = root / name
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(bytes_)
        return file

    def write_manifest(self):
        files = [{"path": path, "size": len(data), "sha256": hashlib.sha256(data).hexdigest()}
                 for path, data in self.contents.items()]
        data = json.dumps({"format": 1, "files": files}).encode()
        self.args.desktop_manifest.write_bytes(data)
        self.args.desktop_manifest_sha256 = hashlib.sha256(data).hexdigest()

    def write_source(self, excluded=("AGENTS.md",), omit=(), replace=None, metadata_overrides=None):
        tracked = {path for path in self.git("ls-files", "-z").decode().split("\x00") if path}
        files = {path: (self.repo / path).read_bytes() for path in tracked - set(excluded) - set(omit)}
        files.update(replace or {})
        export_metadata = {**self.provenance, "excludedTrackedFiles": list(excluded)}
        name = f"Banner-of-the-Broken-Cross-Windows-Source-v{VERSION}.zip"
        self.source_zip = self.args.source_data / name
        with zipfile.ZipFile(self.source_zip, "w") as archive:
            for path, contents in sorted(files.items()):
                archive.writestr(path, contents)
            archive.writestr(ITCH["SOURCE_RELEASE"], json.dumps(export_metadata))
        self.source_metadata = {
            **export_metadata, "privateKeysIncluded": False, "realSavesIncluded": False,
            "archive": {
                "file": name, "bytes": self.source_zip.stat().st_size,
                "sha256": hashlib.sha256(self.source_zip.read_bytes()).hexdigest(),
                "trackedFiles": len(tracked - set(excluded)), "exportMetadataIncluded": True,
            },
            **(metadata_overrides or {}),
        }
        self.put(self.args.source_data, ITCH["SOURCE_RELEASE"], json.dumps(self.source_metadata).encode())
        self.put(self.args.source_data, ITCH["SOURCE_CONTENTS"], b"Matching complete source fixture.")
        self.source_contents = {file.name: file.read_bytes() for file in self.args.source_data.iterdir()}
        self.source_entries = {name: (len(data), hashlib.sha256(data).hexdigest()) for name, data in self.source_contents.items()}
        rows = [{"path": name, "size": size, "sha256": sha} for name, (size, sha) in self.source_entries.items()]
        self.args.source_manifest.write_text(json.dumps({"format": 1, "files": rows}), encoding="utf-8")

    def write_setup(self, overrides=None, omit=()):
        setup, apk = b"MZ Setup fixture", b"PK signed Android fixture"
        self.args.setup_sha256 = hashlib.sha256(setup).hexdigest()
        self.args.apk_sha256 = hashlib.sha256(apk).hexdigest()
        payload = {
            ITCH["SETUP_LAUNCHER"]: setup, f"Android/banner-of-the-broken-cross-v{VERSION}.apk": apk,
            "canonical-assets.json": b"{}",
            **{f'{ITCH["SOURCE_LAYOUT"]}/{name}': data for name, data in self.source_contents.items()},
            **(overrides or {}),
        }
        for name in omit:
            del payload[name]
        manifest = {
            **self.provenance,
            "files": {name: {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
                      for name, data in payload.items()},
        }
        with zipfile.ZipFile(self.args.setup_zip, "w") as archive:
            for name, data in payload.items():
                archive.writestr(name, data)
            archive.writestr(ITCH["SETUP_MANIFEST"], json.dumps(manifest))
            archive.writestr("README.txt", "Extract all and run Setup.")

    def build(self):
        return ITCH["build"](self.args)

    def test_launch_uses_game_executable_and_includes_exact_payload_and_tagged_source(self):
        self.put(self.repo, NOTICE, b"Uncommitted checkout notice")
        result = self.build()
        self.assertEqual(result["layout"], "windows-portable")
        self.assertTrue(result["desktopHashesVerified"] and result["zipCrcVerified"])
        self.assertEqual(result["desktop"]["manifestSha256"], self.args.desktop_manifest_sha256)
        self.assertEqual(result["desktop"]["files"], len(self.contents))
        self.assertEqual(result["sha256"], hashlib.sha256(self.args.output.read_bytes()).hexdigest())
        with zipfile.ZipFile(self.args.output) as archive:
            self.assertEqual(tomllib.loads(archive.read(".itch.toml").decode()), {"actions": [
                {"name": "play", "path": "game/barbelo-horde.exe", "platform": "windows"},
            ]})
            self.assertIsNone(archive.testzip())
            self.assertEqual({name for name in archive.namelist() if name.startswith("game/")},
                             {"game/" + name for name in self.contents})
            for name, data in self.source_contents.items():
                self.assertEqual(archive.read(f'{ITCH["SOURCE_LAYOUT"]}/{name}'), data)
            with zipfile.ZipFile(io.BytesIO(archive.read(f'{ITCH["SOURCE_LAYOUT"]}/{self.source_zip.name}'))) as source:
                self.assertEqual(source.read("desktop-native/main.cjs"), self.git("show", "HEAD:desktop-native/main.cjs"))
                self.assertEqual(source.read("android/app/build.gradle"), self.git("show", "HEAD:android/app/build.gradle"))
                self.assertIn("art-source/fixture.png", source.namelist())
                self.assertIn("tools/fixture.py", source.namelist())
                self.assertNotIn("AGENTS.md", source.namelist())
            for name in [NOTICE, "game/" + NOTICE]:
                self.assertEqual(archive.read(name), self.docs[NOTICE])
            self.assertTrue(all("setup.exe" not in name.lower() for name in archive.namelist()))
        self.assertEqual(result["source"]["sha256"], self.source_entries[self.source_zip.name][1])
        self.assertEqual(result["setupZip"]["sha256"], hashlib.sha256(self.args.setup_zip.read_bytes()).hexdigest())

    def test_refuses_runtime_bytes_that_do_not_match_and_discards_partial_output(self):
        self.put(self.runtime, "broken-cross-native.exe", b"MZ forged engine!")
        with self.assertRaisesRegex(ValueError, "does not match the ownership manifest"):
            self.build()
        self.assertFalse(self.args.output.exists())

    def test_refuses_stale_runtime_version_even_with_a_matching_sha(self):
        name = ITCH["RUNTIME_VERSION_FILES"][0]
        self.contents[name] = json.dumps({"version": "1.2.2"}).encode()
        self.put(self.stage, name, self.contents[name])
        self.write_manifest()
        with self.assertRaisesRegex(ValueError, "Runtime version differs"):
            self.build()
        self.assertFalse(self.args.output.exists())

    def test_refuses_manifest_mismatch_and_unowned_runtime_files(self):
        self.args.desktop_manifest_sha256 = "0" * 64
        with self.assertRaisesRegex(ValueError, "manifest does not match"):
            self.build()
        self.write_manifest()
        self.put(self.runtime, "unowned.txt", b"Unexpected")
        with self.assertRaisesRegex(ValueError, "Runtime files differ"):
            self.build()
        self.assertFalse(self.args.output.exists())

    def test_refuses_installer_listed_as_a_runtime_file(self):
        name = "native-runtime/OtherSetup.exe"
        self.contents[name] = b"MZ installer fixture"
        self.put(self.stage, name, self.contents[name])
        self.write_manifest()
        with self.assertRaisesRegex(ValueError, "Installer executable"):
            self.build()
        self.assertFalse(self.args.output.exists())

    def test_checks_archive_sha_after_a_crc_valid_rewrite(self):
        self.build()
        with zipfile.ZipFile(self.args.output) as original:
            data = {info.filename: original.read(info) for info in original.infolist()}
        entries = ITCH["desktop_entries"](self.args.desktop_manifest.read_bytes(), self.args.desktop_manifest_sha256)
        data["game/barbelo-horde.exe"] = b"MZ a different app"
        malformed = io.BytesIO()
        with zipfile.ZipFile(malformed, "w") as archive:
            for name, content in data.items():
                archive.writestr(name, content)
        with zipfile.ZipFile(malformed) as rewritten:
            self.assertIsNone(rewritten.testzip())
        with self.assertRaisesRegex(ValueError, "Desktop content hash differs inside ZIP"):
            ITCH["validate_zip"](malformed, VERSION, self.source_entries, entries, self.docs)

    def test_exports_one_exact_reusable_setup_companion_for_both_downloads(self):
        self.args.source_data = self.stage / "exported-source"
        self.args.source_manifest = self.stage / "exported-source-owned.json"
        receipt = ITCH["export_source"]("git", self.repo, VERSION, self.args.source_data, self.args.source_manifest)
        self.source_contents = {file.name: file.read_bytes() for file in self.args.source_data.iterdir()}
        self.write_setup()
        result = self.build()
        self.assertEqual(receipt["excludedTrackedFiles"], ["AGENTS.md"])
        self.assertEqual(receipt["archive"]["sha256"], result["source"]["sha256"])
        self.assertEqual(receipt["archive"]["trackedFiles"], result["sourceFiles"])
        with zipfile.ZipFile(self.args.source_data / receipt["archive"]["file"]) as source:
            self.assertIn("art-source/fixture.png", source.namelist())
            self.assertNotIn("AGENTS.md", source.namelist())
            self.assertEqual(source.read("tools/fixture.py"), self.git("show", "HEAD:tools/fixture.py"))
        self.assertTrue(result["setupZip"]["sha256"])

    def test_supports_verified_manual_staging_before_setup_zip_is_assembled(self):
        self.args.setup_zip = self.args.setup_sha256 = self.args.apk_sha256 = None
        result = self.build()
        self.assertIsNone(result["setupZip"])
        self.assertEqual(result["sourceFiles"], self.source_metadata["archive"]["trackedFiles"])

    def test_refuses_source_companion_that_does_not_match_its_tag(self):
        self.write_source(metadata_overrides={"sourceCommit": "0" * 40})
        with self.assertRaisesRegex(ValueError, "Source release metadata does not match"):
            self.build()
        self.assertFalse(self.args.output.exists())

    def test_refuses_zip_that_omits_or_modifies_tagged_source(self):
        for changes, message in (
            ({"omit": ("tests/fixture.test.ts",)}, "Complete source ZIP differs"),
            ({"replace": {"art-source/fixture.png": b"Different art"}}, "Source ZIP content differs"),
        ):
            self.write_source(**changes)
            with self.assertRaisesRegex(ValueError, message):
                self.build()
            self.assertFalse(self.args.output.exists())

    def test_refuses_to_exclude_source_outside_the_reviewed_list(self):
        self.write_source(excluded=("scripts/fixture.mjs",))
        with self.assertRaisesRegex(ValueError, "Unexpected source exclusion"):
            self.build()
        self.assertFalse(self.args.output.exists())

    def test_preserves_public_source_privacy_check_inside_the_nested_archive(self):
        self.write_source(replace={"docs/build.md": b"-----BEGIN " + b"PRIVATE KEY-----"})
        with self.assertRaisesRegex(ValueError, "Private key or credential"):
            self.build()
        self.assertFalse(self.args.output.exists())

    def test_refuses_setup_zip_with_a_different_source_companion(self):
        self.write_setup(overrides={f'{ITCH["SOURCE_LAYOUT"]}/{ITCH["SOURCE_CONTENTS"]}': b"Different source instructions"})
        with self.assertRaisesRegex(ValueError, "Setup and itch source companion differ"):
            self.build()
        self.assertFalse(self.args.output.exists())

    def test_refuses_setup_zip_without_signed_apk(self):
        self.write_setup(omit=(f"Android/banner-of-the-broken-cross-v{VERSION}.apk",))
        with self.assertRaisesRegex(ValueError, "missing its qualified installer, APK"):
            self.build()
        self.assertFalse(self.args.output.exists())

    def test_checks_outer_source_sha_even_if_crc_is_valid(self):
        self.build()
        with zipfile.ZipFile(self.args.output) as original:
            data = {info.filename: original.read(info) for info in original.infolist()}
        entries = ITCH["desktop_entries"](self.args.desktop_manifest.read_bytes(), self.args.desktop_manifest_sha256)
        data[f'{ITCH["SOURCE_LAYOUT"]}/{self.source_zip.name}'] = b"Different source archive with valid outer CRC"
        modified = io.BytesIO()
        with zipfile.ZipFile(modified, "w") as archive:
            for name, content in data.items():
                archive.writestr(name, content)
        with zipfile.ZipFile(modified) as rewritten:
            self.assertIsNone(rewritten.testzip())
        with self.assertRaisesRegex(ValueError, "Setup source companion hash differs inside ZIP"):
            ITCH["validate_zip"](modified, VERSION, self.source_entries, entries, self.docs)


if __name__ == "__main__":
    unittest.main()
