import type { NavigateOptions } from './navigate-options.type';

/**
 * The options of `switchBase`.
 */
export type SwitchBaseOptions = Pick<NavigateOptions, 'replace' | 'viewTransition'>;
