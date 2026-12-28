import { defineConfig } from 'vite';
import getViteConfig from '../../vite-config.js';

export default defineConfig(getViteConfig('@xaendar/devtools', import.meta.dirname, {
  // the entries of core the agent takes its types from, reached through the aliases, read the globals of core
  typeCheckFiles: ['../core/src/globals.d.ts', '../core/src/window.d.ts']
}));
