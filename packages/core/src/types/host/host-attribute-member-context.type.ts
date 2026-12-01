import type { DecoratorMetadataContext } from '@xaendar/types';
import type { EventHost } from '../event/event-host.type';
import type { WebComponentMetadata } from '../web-component/web-component-metadata.type';

/**
 * The context of the member `@HostAttribute` decorates: a field, a getter or an accessor of a web component or of a
 * custom directive, with the metadata of its class.
 */
export type HostAttributeMemberContext = DecoratorMetadataContext<ClassFieldDecoratorContext<EventHost> | ClassGetterDecoratorContext<EventHost> | ClassAccessorDecoratorContext<EventHost>, WebComponentMetadata>;
