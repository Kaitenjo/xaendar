import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

/*
  The Vue page of the framework comparison. The build goes into the public folder of the documentation site,
  which shows it in an iframe.
*/
export default defineConfig({
  base: './',
  build: {
    emptyOutDir: true,
    outDir: '../../public/comparison/vue'
  },
  plugins: [vue()]
});
