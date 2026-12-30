export function androidBuildIsolation(root: string, env?: Record<string, string | undefined>, options?: { needsDebugApk?: boolean }): {
  offline: boolean; temp?: string; launcher?: string; debugKeystore?: string; gradleArgs: string[]; jvmTempArg: string; launcherOptions?: string;
};
