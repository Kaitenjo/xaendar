import { defineConfig } from 'vite';
import getViteConfig from '../../vite-config.js';

export default defineConfig(getViteConfig('@xaendar/storybook', import.meta.dirname, {
  // Storybook finds the preset by this name; the preview entries run in the page of the stories, the first one before any other module
  secondaryEntryPoints: {
    preset: 'src/preset/index.ts',
    renderer: 'src/renderer/index.ts',
    signals: 'src/signals/index.ts',
    preview: 'src/preview/index.ts',
    docs: 'src/docs/index.ts'
  },
  external: [/^node:/, /^virtual:/, /^storybook\//, 'vite', '@xaendar/cli/project'],
  nodeTypes: true,
  // the sources of core the types of the stories come from read its globals
  typeCheckFiles: ['../core/src/globals.d.ts', '../core/src/window.d.ts']
}));
