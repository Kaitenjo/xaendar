import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

/*
  The Xaendar page of the framework comparison, built from the sources of the packages of this repository, as the
  documentation site is. The build goes into the public folder of the site, which shows it in an iframe.
*/
const repository = resolve(import.meta.dirname, '../../../..');

// The paths of the root tsconfig, the only place declaring the aliases: `resolve.tsconfigPaths` does not reach the
// modules of the templates, which are no files
const { compilerOptions: { paths } }: { compilerOptions: { paths: Record<string, [string]> } } = JSON.parse(readFileSync(resolve(repository, 'tsconfig.json'), 'utf-8'));

export default defineConfig({
  root: 'src',
  base: './',
  publicDir: false,
  build: {
    emptyOutDir: true,
    outDir: '../../../public/comparison/xaendar'
  },
  resolve: {
    alias: Object.entries(paths).map(([specifier, [path]]) => ({ find: new RegExp(`^${specifier}$`), replacement: resolve(repository, `${path}.ts`) }))
  },
  server: {
    fs: {
      allow: [repository]
    }
  }
});
