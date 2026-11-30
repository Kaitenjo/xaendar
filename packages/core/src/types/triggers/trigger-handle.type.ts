import type { TriggerList } from './trigger-list.type';

/**
 * What disarms a trigger armed (see `armTriggers`): the timer to clear, the listeners to remove, the elements to stop
 * observing, with the function of the module doing so.
 *
 * N.B. Deliberate, to save memory: a plain object whose `disarm` is a function of the module, called with the object as
 * `this`, instead of a closure created for each trigger of each block waiting, which cost a function and its context.
 */
export type TriggerHandle = {
  /**
   * Disarms the trigger.
   *
   * @param this - The handle.
   * @param armed - The list of triggers the trigger belongs to, which its listeners were added with.
   */
  disarm(this: TriggerHandle, armed: TriggerList): void;
};
