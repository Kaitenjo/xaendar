import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

/*
  The Svelte page of the framework comparison. The build goes into the public folder of the documentation site,
  which shows it in an iframe.
*/
export default defineConfig({
  base: './',
  build: {
    emptyOutDir: true,
    outDir: '../../public/comparison/svelte'
  },
  plugins: [svelte()]
});
