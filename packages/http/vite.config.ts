import { defineConfig } from 'vite';
import getViteConfig from '../../vite-config.js';

export default defineConfig(getViteConfig('@xaendar/http', import.meta.dirname, {
  // the first page calls `provideHttp()`, often without the client and `httpRequest()`, which the pages loaded later use
  preserveModules: true
}));
