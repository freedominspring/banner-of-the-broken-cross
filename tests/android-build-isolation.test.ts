import { describe, expect, it } from 'vitest';
import { join, resolve } from 'node:path';
import { androidBuildIsolation } from '../scripts/android-build-isolation.mjs';

// Pure argument construction; no process, SDK, key, filesystem or build access.
const root = resolve('synthetic-build-context');
const explicit = { BARBELO_ANDROID_OFFLINE: '1', BARBELO_ANDROID_TMP_DIR: resolve('synthetic-tmp'),
  BARBELO_ANDROID_GRADLE_LAUNCHER: resolve('synthetic-gradle.bat'), BARBELO_ANDROID_SDK: resolve('synthetic-sdk'),
  BARBELO_ANDROID_JAVA_HOME: resolve('synthetic-jdk'), GRADLE_USER_HOME: resolve('synthetic-gradle-home') };
describe('explicit offline Android build arguments (unexecuted tools)', () => {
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
    const debugKeystore=resolve('synthetic-existing-debug.keystore');
    expect(androidBuildIsolation(root,{...explicit,BARBELO_ANDROID_DEBUG_KEYSTORE:debugKeystore},{needsDebugApk:true}).debugKeystore).toBe(debugKeystore);
    expect(androidBuildIsolation(root,explicit,{needsDebugApk:false}).debugKeystore).toBeUndefined();
  });
});
