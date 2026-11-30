import type { STOPPED } from '../../models/shared-host-listener/shared-host-listener';

/**
 * An event handled by listeners sharing a native one (see `SharedHostListener`), which tells them when one of them
 * stopped its immediate propagation.
 */
export type StoppableEvent = Event & {
  /**
   * Whether a listener stopped the immediate propagation of the event: set by the `stopImmediatePropagation` the shared
   * listener gives the event.
   */
  [STOPPED]?: boolean;
};
