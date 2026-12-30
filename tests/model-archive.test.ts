import { beforeAll, describe, expect, it } from 'vitest';

// Keep the offline archive checks independent of the active sprite renderer.
const { buildCatalogue, compareCatalogues, CATALOGUE } = await import('../scripts/' + 'catalogue-model-archive.mjs');
const { readFileSync, statSync } = await import('node:' + 'fs');
const { execFileSync } = await import('node:' + 'child_process');
let actual: any;

beforeAll(async () => { actual = await buildCatalogue(); }, 30_000);

describe('retained 3D model archive', () => {
  it('matches every recorded hash, roster entry, metadata field and clip reference', () => {
    const recorded = JSON.parse(readFileSync(CATALOGUE, 'utf8'));
    expect(compareCatalogues(recorded, actual)).toEqual([]);
    expect(actual.models.filter((model: any) => model.kind === 'character')).toHaveLength(90);
    expect(actual.models.filter((model: any) => model.kind === 'attachment')).toHaveLength(14);
    expect(actual.baseline.revision).toBe('d8452a96a154909cf931163e2ea879153922da49');
  });

  it('excludes evolving production QA from preservation hashes while retaining the v0.14.0 combat probe in Git', () => {
    const paths = new Set(actual.files.map((file: any) => file.path));
    for (const name of ['campaign-smoke', 'mission-two-smoke', 'campaign-hud-smoke', 'combat-feel-smoke', 'companion-shots', 'enemy-shots', 'feature-shots', 'smoke', 'horde-smoke', 'sprite-smoke']) {
      expect(paths.has(`scripts/${name}.mjs`), name).toBe(false);
    }
    expect(actual.historicalDependencies.find((file: any) => file.path === 'scripts/combat-feel-smoke.mjs')).toEqual({
      path: 'scripts/combat-feel-smoke.mjs', baselineGitBlob: '2c14943697404939e0835ae792bb99469c4003cd',
    });
    for (const path of ['scripts/model-smoke.mjs', 'scripts/model-gallery.mjs', 'scripts/licenses.mjs']) expect(paths.has(path), path).toBe(true);
    expect(actual.files.filter((file: any) => file.roles.includes('blender-generator-or-editor'))).toHaveLength(8);
  });

  it('resolves all 522 exported actions into the actual editable library and retains its extra actions', () => {
    const source = actual.editableLibrary;
    expect(source.armatures).toHaveLength(104);
    expect(source.exportedActions).toHaveLength(522);
    expect(source.actions).toHaveLength(558);
    expect(source.additionalActions).toHaveLength(36);
    expect(source.additionalActions.every((name: string) => /^hound-default \/ .+\.001$/.test(name))).toBe(true);
    const names = new Set(source.actions);
    for (const action of source.exportedActions) expect(names.has(action), action).toBe(true);
    expect(actual.clipLibraries).toHaveLength(11);
    expect(new Set(actual.models.map((model: any) => model.metadata.rig)).size).toBe(5);
  });

  it('reports byte drift by file path and detects an identity replacement even with an unchanged roster size', () => {
    const file = actual.files.find((entry: any) => entry.path === 'assets/models/christian.b3d');
    const changedFile = { ...file, sha256: '0'.repeat(64) };
    const differences = compareCatalogues({ files: [file] }, { files: [changedFile] });
    expect(differences).toHaveLength(1);
    expect(differences[0]).toContain('assets/models/christian.b3d');
    expect(differences[0]).toContain('.sha256');
    const changedModels = actual.models.map((model: any, index: number) => index === 0 ? { ...model, id: 'unrecorded-identity' } : model);
    expect(compareCatalogues({ models: actual.models }, { models: changedModels }).some((message: string) => message.includes('.id:'))).toBe(true);
    expect(compareCatalogues({ models: actual.models }, { models: actual.models.slice(1) }).length).toBeGreaterThan(0);
  });

  it('runs the default CLI as read-only validation, without modifying the catalogue or any archived file', () => {
    const paths = [CATALOGUE, ...actual.files.map((file: any) => file.path)];
    const snapshots = () => paths.map((path: string) => {
      const file = statSync(path);
      return [path, file.size, file.mtimeMs];
    });
    const before = snapshots();
    const output = execFileSync('node', ['scripts/catalogue-model-archive.mjs'], { encoding: 'utf8', timeout: 25_000 });
    expect(output).toContain('Archive verified (read-only): 90 characters, 14 attachments');
    expect(snapshots()).toEqual(before);
  }, 30_000);
});
