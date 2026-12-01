import type { _Context } from '../context.type';
import type { EventHost } from '../event/event-host.type';
import type { WebComponentMetadata } from '../web-component/web-component-metadata.type';

/**
 * Binds one kind of the host bindings a class declares (its attributes, its styling or its listeners) on the element of
 * an instance, kept in the metadata of the class by the decorator declaring them (see `_bindHost`).
 *
 * @param owner - The component or the directive declaring the bindings.
 * @param element - The host element.
 * @param context - The context the bindings are disposed with.
 * @param metadata - The metadata of the class of the owner.
 */
export type HostBinder = (owner: EventHost, element: Element, context: _Context, metadata: WebComponentMetadata) => void;
