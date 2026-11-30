import type { TriggerHandle } from './trigger-handle.type';

/**
 * What disarms a trigger waiting for a time to pass (`timer`, `load`, the time `idle` fires at the latest).
 */
export type ScheduledTriggerHandle = TriggerHandle & {
  /**
   * The timer to clear, as `setTimeout` returns it.
   */
  readonly id: ReturnType<typeof setTimeout>;
};
