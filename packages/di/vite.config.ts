import { defineConfig } from 'vite';
import getViteConfig from '../../vite-config.js';

export default defineConfig(getViteConfig('@xaendar/di', import.meta.dirname, {
  secondaryEntryPoints: { devtools: 'src/devtools/index.ts' },
  ambientDeclarations: ['src/fixture-providers.d.ts']
}));
