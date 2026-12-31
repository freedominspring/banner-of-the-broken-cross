import { describe, expect, it } from 'vitest';
import { join, posix, sep, win32 } from 'node:path';
import { androidBuildIsolation } from '../scripts/android-build-isolation.mjs';

// Pure argument construction; no process, SDK, key, filesystem or build access.
// Keep the checkout's directory name out of the JVM argument. The project
// itself may contain spaces, but its separately configured temp path may not.
const windows = { style: 'Windows', base: 'X:\\synthetic-android' };
const unix = { style: 'Unix', base: '/synthetic-android' };
function fixture({ style, base }: typeof windows) {
  const paths = style === 'Windows' ? win32 : posix;
  const path = (name: string) => paths.join(base, name);
  return {
    root: path('project with spaces'),
    debugKeystore: path('synthetic-existing-debug.keystore'),
    explicit: {
      BARBELO_ANDROID_OFFLINE: '1', BARBELO_ANDROID_TMP_DIR: path('tmp'),
      BARBELO_ANDROID_GRADLE_LAUNCHER: path(paths === win32 ? 'gradle.bat' : 'gradle'),
      BARBELO_ANDROID_SDK: path('sdk'), BARBELO_ANDROID_JAVA_HOME: path('jdk'), GRADLE_USER_HOME: path('gradle-home'),
    },
  };
}
const { root, explicit, debugKeystore } = fixture(sep === '\\' ? windows : unix);
describe('explicit offline Android build arguments (unexecuted tools)', () => {
  it.each([windows, unix])('constructs absolute $style fixtures independently of the checkout', spec => {
    const sample = fixture(spec);
    const { BARBELO_ANDROID_OFFLINE, ...paths } = sample.explicit;
    for (const path of [sample.root, sample.debugKeystore, ...Object.values(paths)]) {
      expect((spec.style === 'Windows' ? win32 : posix).isAbsolute(path)).toBe(true);
    }
    expect(paths.BARBELO_ANDROID_TMP_DIR).not.toMatch(/[\s"']/);
    // Production uses host-native path semantics. A drive-letter path on
    // Unix must not accidentally be treated as an absolute local path.
    if (spec.style === 'Windows' && sep === '/') {
      expect(() => androidBuildIsolation(sample.root, sample.explicit)).toThrow('explicit absolute');
    } else {
      expect(androidBuildIsolation(sample.root, sample.explicit).temp).toBe(paths.BARBELO_ANDROID_TMP_DIR);
    }
  });
  it.each(['temp with spaces', 'temp"quoted', "temp'quoted"])('rejects ambiguous JVM temp component %j', component => {
    const temp = join(explicit.BARBELO_ANDROID_TMP_DIR, component);
    expect(() => androidBuildIsolation(root, { ...explicit, BARBELO_ANDROID_TMP_DIR: temp })).toThrow('without whitespace or quotes');
  });
  it('forms explicit project-cache, dependency/SDK offline and both JVM temp settings', () => {
    const options = androidBuildIsolation(root, explicit);
    expect(options.offline).toBe(true); expect(options.launcher).toBe(explicit.BARBELO_ANDROID_GRADLE_LAUNCHER);
    expect(options.gradleArgs).toEqual(['--project-cache-dir', join(root, 'android', '.gradle'), '--offline', '-Pandroid.builder.sdkDownload=false']);
    expect(options.jvmTempArg).toBe(` -Djava.io.tmpdir=${explicit.BARBELO_ANDROID_TMP_DIR}`);
    expect(options.launcherOptions).toBe(options.jvmTempArg.trim());
  });
  it.each(Object.keys(explicit).filter(key => key !== 'BARBELO_ANDROID_OFFLINE'))('refuses a missing/relative %s rather than using a default', key => {
    expect(() => androidBuildIsolation(root, { ...explicit, [key]: undefined })).toThrow('explicit absolute');
    expect(() => androidBuildIsolation(root, { ...explicit, [key]: 'relative' })).toThrow('absolute');
  });
  it.each(['JAVA_TOOL_OPTIONS', 'JDK_JAVA_OPTIONS', '_JAVA_OPTIONS', 'JAVA_OPTS', 'GRADLE_OPTS'])('refuses inherited %s without printing its contents', key => {
    let message = ''; try { androidBuildIsolation(root, { ...explicit, [key]: 'synthetic-private-options' }); } catch (error: any) { message = error.message; }
    expect(message).toContain(`empty inherited ${key}`); expect(message).not.toContain('synthetic-private-options');
  });
  it.each(['maybe', '', 'true'])('refuses ambiguous offline setting %j', flag => {
    expect(() => androidBuildIsolation(root, { ...explicit, BARBELO_ANDROID_OFFLINE: flag })).toThrow('must be0 or1');
  });
  it('does not change ordinary default launcher options or silently enable offline mode', () => {
    const options = androidBuildIsolation(root, {}); expect(options.offline).toBe(false); expect(options.launcherOptions).toBeUndefined();
    expect(options.gradleArgs).toEqual(['--project-cache-dir', join(root, 'android', '.gradle')]);
  });
  it('requires the existing debug identity only when the offline phase builds a debug APK', () => {
    expect(() => androidBuildIsolation(root, explicit, {needsDebugApk:true})).toThrow('original existing identity');
    expect(androidBuildIsolation(root,{...explicit,BARBELO_ANDROID_DEBUG_KEYSTORE:debugKeystore},{needsDebugApk:true}).debugKeystore).toBe(debugKeystore);
    expect(androidBuildIsolation(root,explicit,{needsDebugApk:false}).debugKeystore).toBeUndefined();
  });
});
