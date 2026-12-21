import { defineConfig } from 'vite';
import getViteConfig from '../../vite-config.js';

export default defineConfig(getViteConfig('@xaendar/compiler', import.meta.dirname, {
  secondaryEntryPoints: {
    extension: 'src/extension-api.ts',
    testing: 'src/testing/index.ts'
  }
}));
