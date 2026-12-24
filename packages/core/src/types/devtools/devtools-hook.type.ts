import type { _Effect as Effect } from '@xaendar/reactivity';
import type { NoArgsVoidFunction } from '@xaendar/types';
import type { CustomElement } from '../../models/custom-element/custom-element';

/**
 * What the runtime tells the devtools of the application they inspect, in development only: each member is called where
 * it is set, so that the devtools listen to what they show and nothing else.
 */
export type DevtoolsHook = {
  /**
   * Called in place of each run of an effect, the first one included: it calls `run`, once, and lets its error through.
   *
   * @param effect - The effect.
   * @param run - Runs the effect.
   */
  effect?(effect: Effect, run: NoArgsVoidFunction): void;
  /**
   * Called in place of each connection of a component, which starts and renders it: it calls `run`, once, and lets its
   * error through. A component waiting for its hydration connects without rendering, and is connected again once it
   * hydrates.
   *
   * @param component - The component.
   * @param run - Connects the component.
   */
  connection?(component: CustomElement, run: NoArgsVoidFunction): void;
  /**
   * Called when the HTML rendered on the server is not the one the browser renders.
   *
   * @param host - The tag name of the component hydrating.
   * @param detail - What differs.
   */
  mismatch?(host: string, detail: string): void;
};
