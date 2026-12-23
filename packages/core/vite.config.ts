import { defineConfig } from 'vite';
import getViteConfig from '../../vite-config.js';

export default defineConfig(getViteConfig('@xaendar/core', import.meta.dirname, { 
  secondaryEntryPoints: { 
    devtools: 'src/devtools/index.ts',
    signals: 'src/signals/index.ts',
    testing: 'src/testing/index.ts'
  }, 
  removeGlobalDeclarations: true 
}));
