import type { KeyEventFilter } from '@xaendar/internals';
import type { EventHost } from '../event/event-host.type';
import type { HostListenerHandler } from './host-listener-handler.type';
import type { HostListenerStart } from './host-listener-start.type';

/**
 * An event a web component or a custom directive listens to, declared by `@HostListener`: on its host element, or on
 * the window or the document.
 */
export type HostListenerBinding = {
  /**
   * The name of the event, without the prefix naming its target.
   */
  readonly name: string,
  /**
   * The target listened to instead of the host element: `window`, `document` or `visualViewport`, left out for the host element.
   */
  readonly target?: 'window' | 'document' | 'visualViewport',
  /**
   * The options the listener is added with.
   */
  readonly options: Pick<AddEventListenerOptions, 'capture' | 'once' | 'passive'> | undefined,
  /**
   * The key the listener is filtered by, for a key event (`keydown.enter`): the method is called only for that key, with
   * exactly its modifiers. Left out for any other event.
   */
  readonly key?: KeyEventFilter,
  /**
   * Tells whether an event is the one of {@link key}, given with it. Kept here, as {@link start}, so that a bundle holds
   * the reader of the keys only when a listener names one.
   */
  readonly isKey?: (key: KeyEventFilter, event: Event) => boolean,
  /**
   * Starts the listener of an owner on {@link target}, given with it. Left out for the host element.
   */
  readonly start?: HostListenerStart,
  /**
   * Set for a key event declaring `once`, which is not given to the browser: the listener leaves at the first event of
   * its key, not at the first key event, which may be another key. Left out for any other listener.
   */
  readonly keyOnce?: true,
  /**
   * What identifies the member decorated, its name or, private, a symbol of its own: a subclass decorating its override
   * alike replaces the binding of its parent, which would read the override too.
   */
  readonly member: string | symbol,
  /**
   * Reads the decorated method of an instance, which handles the event.
   */
  readonly read: (owner: EventHost) => HostListenerHandler
};
