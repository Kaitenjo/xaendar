import { defineConfig } from 'vite';
import getViteConfig from '../../vite-config.js';

export default defineConfig(getViteConfig('@xaendar/signals', import.meta.dirname, {
  // the functions of `SmallSet`, which only this package uses
  bundled: ['@xaendar/common']
}));
