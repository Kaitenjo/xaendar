import { defineConfig } from 'vite';
import getViteConfig from '../../vite-config.js';

export default defineConfig(getViteConfig('@xaendar/pwa', import.meta.dirname, {
  // the plugin of Vite, for Node, apart from the main entry, which an application bundles
  secondaryEntryPoints: { vite: 'src/vite/index.ts' },
  // the worker the plugin bundles, found by its path (`findWorkerModule`)
  internalEntryPoints: { worker: 'src/worker/index.ts' },
  external: ['vite'],
  nodeTypes: true
}));
