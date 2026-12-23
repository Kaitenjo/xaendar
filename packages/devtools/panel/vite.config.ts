import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const repository = resolve(import.meta.dirname, '../../..');

// The paths of the root tsconfig, the only place declaring the aliases: `resolve.tsconfigPaths` does not reach the
// modules of the templates, which are no files
const { compilerOptions: { paths } }: { compilerOptions: { paths: Record<string, [string]> } } = JSON.parse(readFileSync(resolve(repository, 'tsconfig.json'), 'utf-8'));

export default defineConfig({
  root: 'src',
  // Served at the address of the dev server the project chose, and from the folder of the browser extension
  base: './',
  resolve: {
    alias: Object.entries(paths).map(([specifier, [path]]) => ({
      find: new RegExp(`^${specifier.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`),
      replacement: resolve(repository, `${path}.ts`)
    }))
  },
  build: {
    outDir: resolve(repository, 'dist/@xaendar/devtools/panel'),
    emptyOutDir: true
  }
});
