import { defineConfig } from 'vite';
import getViteConfig from '../../vite-config.js';

export default defineConfig(getViteConfig('@xaendar/pwa', import.meta.dirname, {
  // the plugin of Vite, for Node, and the worker it bundles, apart from the main entry, which an application bundles
  secondaryEntryPoints: { vite: 'src/vite/index.ts', worker: 'src/worker/index.ts' },
  external: [/^node:/, 'vite'],
  nodeTypes: true
}));
