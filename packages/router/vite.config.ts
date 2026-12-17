import { defineConfig } from 'vite';
import getViteConfig from '../../vite-config.js';

export default defineConfig(getViteConfig('@xaendar/router', import.meta.dirname, {
  secondaryEntryPoints: {
    testing: 'src/testing/index.ts'
  },
  // the members of `Router` its features extend, `protected`, are no part of its API
  stripInternal: true
}));
