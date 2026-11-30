import type { TriggerHandle } from './trigger-handle.type';

/**
 * A list of triggers armed, as the triggers and what disarms them take it, whatever the function it runs receives (see
 * `ArmedTriggers`).
 */
export type TriggerList = {
  /**
   * Fires the list, once.
   */
  fire(): void;
  /**
   * Fires the list at an event: the list is the listener of its triggers listening to events.
   */
  handleEvent(): void;
  /**
   * Adds what disarms a trigger armed for the list.
   *
   * @param handle - What disarms the trigger.
   */
  add(handle: TriggerHandle): void;
};
