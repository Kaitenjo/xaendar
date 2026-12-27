import { defineConfig } from 'vite';
import getViteConfig from '../../vite-config.js';

export default defineConfig(getViteConfig('@xaendar/common', import.meta.dirname, {
  // the server of an application in production, for Node, apart from the main entry, which an application bundles
  secondaryEntryPoints: { node: 'src/node/index.ts' },
  external: [/^node:/],
  nodeTypes: true
}));
