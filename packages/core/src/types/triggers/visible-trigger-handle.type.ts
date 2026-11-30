import type { TriggerHandle } from './trigger-handle.type';
import type { VisibleWatch } from './visible-watch.type';

/**
 * What disarms a `visible` trigger: the elements to stop observing, and the observer watching them.
 */
export type VisibleTriggerHandle = TriggerHandle & {
  /**
   * The observer watching the elements, shared with the other triggers observing with the same options.
   */
  readonly watch: VisibleWatch;
  /**
   * The elements watched for the trigger.
   */
  readonly elements: readonly Element[];
};
