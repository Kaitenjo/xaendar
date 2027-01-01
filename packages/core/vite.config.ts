import { defineConfig } from 'vite';
import getViteConfig from '../../vite-config.js';

export default defineConfig(getViteConfig('@xaendar/core', import.meta.dirname, { 
  secondaryEntryPoints: { 
    'apply-decorators': 'src/apply-decorators/index.ts',
    devtools: 'src/devtools/index.ts',
    polyfills: 'src/polyfills/index.ts',
    testing: 'src/testing/index.ts'
  }, 
  removeGlobalDeclarations: true,
  // Referenced by the declarations of the main entry, which every application imports
  ambientDeclarations: ['src/ungap-custom-elements.d.ts', 'src/fixture-providers.d.ts']
}));
