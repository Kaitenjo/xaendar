import type { SourceFile } from '../../../../core/sources/source-files.utils';

/**
 * The snippet `main.ts`, shown by the API reference of core/polyfills.
 */
export const BUILT_IN_ELEMENTS_MAIN: SourceFile = {
  name: 'main.ts',
  lang: 'ts',
  code: `import { loadBuiltInElements } from '@xaendar/core/polyfills';
import { loadSignals } from '@xaendar/signals';

loadSignals();
await loadBuiltInElements(() => import('@ungap/custom-elements'));
await import('./bootstrap');`
};
