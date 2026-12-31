import { NoArgsVoidFunction } from '@xaendar/types';

/**
 * Options for configuring an effect.
 */
export type EffectOptions = {
  /**
   * Called once, when the effect is disposed, before it stops watching its dependencies: not when the component of the
   * effect is suspended, removed by code with the DOM APIs, whose `onDisconnect` runs instead.
   */
  onCleanup?: NoArgsVoidFunction;
  /**
   * Called before each run of the effect, the first one included. An error it throws is reported in a microtask, the run
   * going on.
   */
  onBeforeRun?: () => void;
  /**
   * Called after each run of the effect, the first one included, also when the run throws.
   */
  onAfterRun?: () => void;
}