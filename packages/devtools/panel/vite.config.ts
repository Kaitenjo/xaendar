import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { rolldown } from 'rolldown';
import { defineConfig, type Plugin } from 'vite';

const repository = resolve(import.meta.dirname, '../../..');
const extension = resolve(import.meta.dirname, '../extension');

// The paths of the root tsconfig, the only place declaring the aliases: `resolve.tsconfigPaths` does not reach the
// modules of the templates, which are no files
const { compilerOptions: { paths } }: { compilerOptions: { paths: Record<string, [string]> } } = JSON.parse(readFileSync(resolve(repository, 'tsconfig.json'), 'utf-8'));

/**
 * Makes the folder of the panel the one of the browser extension too: its manifest, with the version of the package, and
 * its scripts, each one a file of its own, no module, as the browser runs them.
 *
 * @returns The plugin.
 */
function browserExtension(): Plugin {
  return {
    name: 'devtools-browser-extension',
    apply: 'build',
    async generateBundle() {
      const { version }: { version: string } = JSON.parse(readFileSync(resolve(extension, '../package.json'), 'utf-8'));
      const manifest: object = JSON.parse(readFileSync(resolve(extension, 'manifest.json'), 'utf-8'));
      this.emitFile({ type: 'asset', fileName: 'manifest.json', source: JSON.stringify({ ...manifest, version }, null, 2) });
      for (const fileName of ['devtools.html', 'icon.png']) {
        this.emitFile({ type: 'asset', fileName, source: readFileSync(resolve(extension, fileName)) });
      }

      for (const name of ['content', 'devtools']) {
        const bundle = await rolldown({ input: resolve(extension, `${name}.ts`) });
        const { output: [{ code }] } = await bundle.generate({ format: 'iife', minify: true });
        this.emitFile({ type: 'asset', fileName: `${name}.js`, source: code });
        await bundle.close();
      }
    }
  };
}

export default defineConfig({
  root: 'src',
  // Served at the address of the dev server the project chose, and from the folder of the browser extension
  base: './',
  plugins: [browserExtension()],
  resolve: {
    alias: Object.entries(paths).map(([specifier, [path]]) => ({
      find: new RegExp(`^${specifier.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`),
      replacement: resolve(repository, `${path}.ts`)
    }))
  },
  build: {
    outDir: resolve(repository, 'dist/@xaendar/devtools/panel'),
    emptyOutDir: true,
    rolldownOptions: {
      treeshake: {
        // As the published packages declare: importing something of theirs does not link the directives they export
        moduleSideEffects: [{ test: /\/packages\/[\w-]+\/src\/public-api\.ts$/, sideEffects: false }]
      }
    }
  }
});
