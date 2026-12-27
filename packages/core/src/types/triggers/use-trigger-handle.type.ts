import type { TriggerHandle } from './trigger-handle.type';
import type { TriggerList } from './trigger-list.type';

/**
 * What disarms the `interaction` of a `@defer` watching its own `@placeholder` (see `whenUsed`): the handle is the
 * listener itself, since it tells the events using an element from the other ones.
 */
export type UseTriggerHandle = TriggerHandle & {
  /**
   * The elements listened to.
   */
  readonly targets: readonly Element[];
  /**
   * The list of triggers the use of an element fires.
   */
  readonly list: TriggerList;
  /**
   * Fires the list at an event using an element.
   *
   * @param this - The handle.
   * @param event - The event.
   */
  handleEvent(this: UseTriggerHandle, event: Event): void;
};
