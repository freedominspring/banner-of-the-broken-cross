import { defineConfig } from 'vite';
import { readdirSync, rmSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import firearmModels from './src/game/data/firearm-models.json' with { type: 'json' };
import modelRoster from './assets/models/manifest.json' with { type: 'json' };
let archivedModelOutput: string | undefined;
const serpent = modelRoster.characters.leviathan;
const runtimeModelFiles = new Set([
  ...Object.values(firearmModels), 'manifest.json', serpent.mesh, modelRoster.clips[serpent.clips], modelRoster.texture,
]);
export default defineConfig({
  base: './',
  publicDir: 'assets',
  server: { port: 5173, host: '127.0.0.1', watch:{ignored:['**/releases/**','**/backups/**','**/screenshots/**']} },
  // No third-party browser dependencies are shipped; avoid scanning historical
  // release checkouts and asset archives for dependencies that do not exist.
  optimizeDeps:{noDiscovery:true,include:[]},
  build: { outDir: 'dist', target: 'es2022', sourcemap: true },
  plugins: [{name:'shared-build-version',generateBundle() { this.emitFile({type:'asset',fileName:'build-version.json',source:JSON.stringify({version:JSON.parse(readFileSync('package.json','utf8')).version})+'\n'}); }}, {name:'ship-release-notices',
    generateBundle() {
      const { bundle: { resources } } = JSON.parse(readFileSync('src-tauri/native-bundle.conf.json', 'utf8'));
      for (const name of Object.values(resources)) {
        if (typeof name === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]+$/.test(name)) this.emitFile({ type: 'asset', fileName: name, source: readFileSync(name) });
      }
    }}, {name:'keep-model-library-in-source-archive',
    // Development and test servers do not own a production dist directory.
    apply: 'build',
    configResolved(config) {
      if(resolve(config.root,config.build.outDir)!==resolve(config.root,'dist'))throw Error('Review archive packaging before changing build.outDir');
      archivedModelOutput=resolve(config.root,'dist','models');
    },
    closeBundle() {
      if(!archivedModelOutput)return;
      // The shared PC/Android build needs the firearm viewmodels and the Storm
      // Leviathan's original mesh, animation and materials.
      const files = readdirSync(archivedModelOutput, { withFileTypes: true }).filter(entry => entry.isFile());
      for (const file of runtimeModelFiles) {
        if (!files.some(entry => entry.name === file)) throw new Error(`Missing runtime model file: ${file}`);
      }
      for (const entry of files) {
        if (!runtimeModelFiles.has(entry.name) && !/\.md$/i.test(entry.name)) rmSync(resolve(archivedModelOutput, entry.name));
      }
    }
  }],
  test: { environment: 'node', include: ['tests/**/*.test.ts'], testTimeout: 120000 },
} as any);
