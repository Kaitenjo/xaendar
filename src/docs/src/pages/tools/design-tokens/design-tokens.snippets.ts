import type { SourceFile } from '../../../core/sources/source-files.utils';

/**
 * The snippet `vite.config.ts` of a Vue project, shown by the page tools/design-tokens.
 */
export const VUE_CONFIG: SourceFile = {
  name: 'vite.config.ts',
  lang: 'ts',
  code: `import vue from '@vitejs/plugin-vue';
import { designTokens } from '@xaendar/design-tokens';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [vue(), designTokens({ tokens: ['@acme/ui/tokens.css', 'src/tokens.css'] })]
});`
};
