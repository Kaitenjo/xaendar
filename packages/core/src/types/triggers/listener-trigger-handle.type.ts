import type { TriggerHandle } from './trigger-handle.type';

/**
 * What disarms a trigger listening to events (`interaction`, `hover`): the list of triggers is the listener itself.
 */
export type ListenerTriggerHandle = TriggerHandle & {
  /**
   * The nodes listened to.
   */
  readonly targets: readonly EventTarget[];
  /**
   * The events listened to.
   */
  readonly events: readonly string[];
  /**
   * Whether they are listened to in the capture phase.
   */
  readonly capture: boolean;
};
