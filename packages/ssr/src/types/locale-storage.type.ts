import type { NoArgsFunction } from '@xaendar/types';

/**
 * The part of `AsyncLocalStorage` of `node:async_hooks` the locale of a page is kept with, written here since the package
 * depends on no type of Node.
 */
export type LocaleStorage = {
  /**
   * Runs a function with a locale, which the asynchronous work it starts reads too.
   */
  readonly run: <Result>(locale: string, fn: NoArgsFunction<Result>) => Result;
  /**
   * Gives the locale the code running was given, `undefined` out of any.
   */
  readonly getStore: () => string | undefined;
};
