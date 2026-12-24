import { defineConfig } from 'vite';
import getViteConfig from '../../vite-config.js';

export default defineConfig(getViteConfig('@xaendar/reactivity', import.meta.dirname, {
  // the global `Signal`, declared by the package for its declarations to be bundled, comes from @xaendar/signals
  removeGlobalDeclarations: true
}));
