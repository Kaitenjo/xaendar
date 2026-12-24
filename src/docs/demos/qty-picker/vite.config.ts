import path from 'node:path';
import { defineConfig } from 'vite';

/*
  Builds the Xaendar component as one ES module, with the framework bundled into it: the applications that
  embed it only import this file, and need no Xaendar dependency of their own.

  The framework comes from the sources of the packages of this repository, as in the documentation site, so that
  the demo is always the one of the version being released.
*/
const packages = path.resolve(import.meta.dirname, '../../../../packages');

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
    alias: ['common', 'core', 'internals', 'reactivity', 'signals', 'types']
      .map(name => ({ find: new RegExp(`^@xaendar/${name}$`), replacement: path.join(packages, name, 'src/public-api.ts') }))
  }
});
