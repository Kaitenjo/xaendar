import type { Cleanup } from '../cleanup.type';
import type { EventHost } from '../event/event-host.type';
import type { HostListenerBinding } from './host-listener-binding.type';

/**
 * Starts a `@HostListener` listening elsewhere than on the host element, for an owner: gives what stops it, disposed when
 * the context of the owner is cleared.
 */
export type HostListenerStart = (owner: EventHost, binding: HostListenerBinding) => Cleanup;
