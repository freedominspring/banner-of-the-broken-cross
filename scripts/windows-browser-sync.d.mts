export function compareVersions(a: string, b: string): number;
export function browserReleaseVersion(folder: string): string | null;
export function syncBrowserFiles(source: string, target: string): { copied: number; unchanged: number };
