import type { _Effect as Effect } from '@xaendar/reactivity';
import type { StructuralDirective } from '../models/structural-directive/structural-directive';

/**
 * A structural directive applied to an element, as the effect evaluating it takes it (see `renderStructuralElement`):
 * the directive and its last outcome.
 */
export type StructuralEvaluation = {
  /**
   * The structural directive. `null` only on an element whose structural directives are all applied by conditional
   * bindings (see `StructuralElement`).
   */
  directive: StructuralDirective | null;
  /**
   * The effect evaluating the directive: `null` until it is created, and where there is no directive.
   */
  effect: Effect | null;
  /**
   * How many times the directive was evaluated: an asynchronous outcome counts only while it is the one of the last
   * evaluation, and none does once the scope applying the directive is cleared.
   */
  evaluation: number;
  /**
   * The last outcome of the directive: `undefined` while the first one, asynchronous, is pending. `true` where there is
   * no directive.
   */
  outcome: boolean | undefined;
};
