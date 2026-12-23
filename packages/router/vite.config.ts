import { defineConfig } from 'vite';
import getViteConfig from '../../vite-config.js';

export default defineConfig(getViteConfig('@xaendar/router', import.meta.dirname, {
  secondaryEntryPoints: {
    testing: 'src/testing/index.ts',
    // the compiler extension, for Node: built apart from the main entry, which an application bundles
    compiler: 'src/compiler/index.ts'
  },
  // the declarations of the compiler entry are generated from the sources of the compiler, which use Node
  nodeTypes: true,
  // the members of `Router` its features extend, `protected`, are no part of its API
  stripInternal: true
}));
