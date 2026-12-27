import type { UNWATCHED, WATCHED } from '../utils/watched-symbols/watched-symbols';
import type { SignalOptions } from './signal-options.type';

/**
 * The options a `State` accepts: the ones of {@link SignalOptions}, with `watched` and `unwatched` under the symbols of
 * the proposal too, which win over the names.
 *
 * @template T - The value type held by the signal.
 */
export type StateOptions<T> = SignalOptions<T> & {
  /**
   * `watched`, as the proposal names it.
   */
  [WATCHED]?: SignalOptions<T>['watched'];
  /**
   * `unwatched`, as the proposal names it.
   */
  [UNWATCHED]?: SignalOptions<T>['unwatched'];
};
