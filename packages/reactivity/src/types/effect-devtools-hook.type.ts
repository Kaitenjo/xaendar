import type { NoArgsVoidFunction } from '@xaendar/types';
import type { Effect } from './effect.type';

/**
 * What the effects tell the devtools of the application they inspect, in development only: the member is called where it
 * is set.
 */
export type EffectDevtoolsHook = {
  /**
   * Called in place of each run of an effect, the first one included: it calls `run`, once, and lets its error through.
   *
   * @param effect - The effect.
   * @param run - Runs the effect.
   */
  effect?(effect: Effect, run: NoArgsVoidFunction): void;
};
