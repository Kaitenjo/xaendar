import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

/*
  Builds the Xaendar component as one ES module, with the framework bundled into it: the applications that
  embed it only import this file, and need no Xaendar dependency of their own.

  The framework comes from the sources of the packages of this repository, as in the documentation site, so that
  the demo is always the one of the version being released.
*/
const repository = resolve(import.meta.dirname, '../../../..');

// The paths of the root tsconfig, the only place declaring the aliases: `resolve.tsconfigPaths` does not reach the
// modules of the templates, which are no files
const { compilerOptions: { paths } }: { compilerOptions: { paths: Record<string, [string]> } } = JSON.parse(readFileSync(resolve(repository, 'tsconfig.json'), 'utf-8'));

export default defineConfig({
  build: {
    emptyOutDir: true,
    lib: {
      entry: 'src/public-api.ts',
      fileName: 'qty-picker',
      formats: ['es']
    },
    rollupOptions: {
      output: {
        codeSplitting: false
      }
    }
  },
  resolve: {
    alias: Object.entries(paths).map(([specifier, [path]]) => ({ find: new RegExp(`^${specifier}$`), replacement: resolve(repository, `${path}.ts`) }))
  }
});
