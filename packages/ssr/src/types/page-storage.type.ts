import type { NoArgsFunction } from '@xaendar/types';
import type { PageContext } from './page-context.type';

/**
 * The part of `AsyncLocalStorage` of `node:async_hooks` the page being rendered is kept with, written here since the
 * package depends on no type of Node.
 */
export type PageStorage = {
  /**
   * Runs a function in a page, which the asynchronous work it starts knows too.
   */
  readonly run: <Result>(page: PageContext, fn: NoArgsFunction<Result>) => Result;
  /**
   * Gives the page of the code running, `undefined` out of any.
   */
  readonly getStore: () => PageContext | undefined;
};
