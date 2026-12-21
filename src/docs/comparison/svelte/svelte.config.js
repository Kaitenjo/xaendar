import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

/*
  TypeScript in the components, stripped by Vite.
*/
export default {
  preprocess: vitePreprocess({ script: true })
};
