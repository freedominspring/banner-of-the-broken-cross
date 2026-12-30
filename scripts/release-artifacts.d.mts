export interface ReleaseFile { path: string; size: number; sha256: string }
export interface TreeManifest { format: number; files: ReleaseFile[] }
export const latestNames: {setup: string; apk: string; zip: string; itch: string};
export function sha256(file: string): Promise<string>;
export function plainTreeFiles(directory: string): string[];
export function treeManifest(directory: string): Promise<TreeManifest>;
export function clearGeneratedFiles(root: string, directory: string, manifest: TreeManifest): Promise<number>;
export function verifiedLatestCopy(source: string, directory: string, name: string, expectedSha256?: string): Promise<{file: string; sha256: string; size: number}>;
export function taggedSource(root: string, version: string): {tag: string; commit: string};
export function canonicalAssetManifest(root: string): Promise<TreeManifest>;
export function isDeveloperSource(path: string): boolean;
export function prepareDeveloperSource(root: string, destination: string, provenance: Record<string, unknown>): Promise<TreeManifest>;
