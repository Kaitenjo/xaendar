import { defineConfig } from 'vite';
import getViteConfig from '../../vite-config.js';

export default defineConfig(getViteConfig('@xaendar/i18n', import.meta.dirname, {
  // the compiler extension and the readers of messages, for Node: built apart from the main entry, which an application bundles
  secondaryEntryPoints: { compiler: 'src/compiler/index.ts' },
  // the module of the languages the plugin of build-tools writes for the application
  ambientDeclarations: 'src/virtual.d.ts',
  // the resources of core, reached through the alias, read its globals
  // the declarations of the compiler entry are generated from the sources of the compiler, which use Node
  nodeTypes: true,
  typeCheckFiles: ['../core/src/globals.d.ts', '../core/src/window.d.ts']
}));
