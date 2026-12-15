import type { QueryHandling } from './query-handling.type';
import type { QueryInput } from './query-input.type';

/**
 * How `href` and `navigate` make the URL of a target.
 */
export type HrefOptions = {
  /**
   * Query parameters added to the ones of the target, winning over them.
   */
  readonly query?: QueryInput;
  /**
   * How the query is made from the current one, `replace` by default.
   */
  readonly queryHandling?: QueryHandling;
};
