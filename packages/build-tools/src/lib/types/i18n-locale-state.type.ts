import type { I18nRuntimeState } from './i18n-runtime-state.type';

/**
 * What the dev server of an application compiled in one locale follows, when the `i18n` option names the files of its catalog.
 */
export type I18nLocaleState = Pick<I18nRuntimeState, 'files' | 'messageModules'>;
