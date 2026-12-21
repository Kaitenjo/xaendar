import { defineConfig } from 'vite';
import getViteConfig from '../../vite-config.js';

export default defineConfig(getViteConfig('@xaendar/http', import.meta.dirname, {
  // the resources of core, reached through the alias, read its globals
  typeCheckFiles: ['../core/src/globals.d.ts', '../core/src/window.d.ts']
}));
