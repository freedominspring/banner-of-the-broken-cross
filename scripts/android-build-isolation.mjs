import { isAbsolute, join } from 'node:path';

/** Form explicit isolated/offline arguments without I/O or launching tools.
 * These settings are not a filesystem sandbox or proof of zero C writes. */
export function androidBuildIsolation(root, env = process.env, { needsDebugApk = false } = {}) {
  const value = env.BARBELO_ANDROID_OFFLINE;
  if (value !== undefined && value !== '0' && value !== '1') throw Error('BARBELO_ANDROID_OFFLINE must be0 or1.');
  const offline = value === '1', temp = env.BARBELO_ANDROID_TMP_DIR, launcher = env.BARBELO_ANDROID_GRADLE_LAUNCHER, debugKeystore = env.BARBELO_ANDROID_DEBUG_KEYSTORE;
  for (const [label, path] of [['temporary directory', temp], ['Gradle launcher', launcher], ['debug keystore', debugKeystore]]) {
    if (path !== undefined && (!path.trim() || !isAbsolute(path))) throw Error(`Android ${label} must be an explicit absolute path.`);
  }
  if (temp && /[\s"']/.test(temp)) throw Error('Use an absolute Android temporary path without whitespace or quotes for unambiguous JVM arguments.');
  if (offline) {
    for (const key of ['BARBELO_ANDROID_TMP_DIR', 'BARBELO_ANDROID_GRADLE_LAUNCHER', 'BARBELO_ANDROID_SDK', 'BARBELO_ANDROID_JAVA_HOME', 'GRADLE_USER_HOME']) {
      if (!env[key] || !isAbsolute(env[key])) throw Error(`Offline Android build requires an explicit absolute ${key}; no discovery fallback.`);
    }
    if (needsDebugApk && !debugKeystore) throw Error('Offline debug APK requires BARBELO_ANDROID_DEBUG_KEYSTORE referencing its original existing identity.');
  }
  if (offline || temp) {
    for (const key of ['JAVA_TOOL_OPTIONS', 'JDK_JAVA_OPTIONS', '_JAVA_OPTIONS', 'JAVA_OPTS', 'GRADLE_OPTS']) {
      if (env[key]?.trim()) throw Error(`Offline Android build requires an empty inherited ${key}; use the explicit reviewed build settings.`);
    }
  }
  return { offline, temp, launcher, debugKeystore,
    gradleArgs: ['--project-cache-dir', join(root, 'android', '.gradle'), ...(offline ? ['--offline', '-Pandroid.builder.sdkDownload=false'] : [])],
    jvmTempArg: temp ? ` -Djava.io.tmpdir=${temp}` : '',
    // Java launcher AND Gradle's single-use daemon receive the same temp path.
    launcherOptions: temp ? `-Djava.io.tmpdir=${temp}` : undefined,
  };
}
