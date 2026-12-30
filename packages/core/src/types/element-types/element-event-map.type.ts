import type { DeclaredEventMap } from './declared-event-map.type';
import type { WithoutNames } from './without-names.type';

/**
 * The events of the element of a component, by name, as `addEventListener` receives them: the native events of an
 * element (`HTMLElementEventMap`), a `CustomEvent` for each `@Event` of the class, its `detail` the value emitted, and a
 * `CustomEvent` for the change event of each `@Model` (`<name>Change`), its `detail` the new value.
 *
 * An output named like a native event (`input`, `change`) has its own type alone. Every class extending `CustomElement`
 * types its `addEventListener` and `removeEventListener` with these events, so that
 * `card.addEventListener('closed', event => event.detail)` knows the `detail`; JSX and Vue declarations read the map too.
 *
 * @template Element - The class of the component.
 *
 * @example
 * ```ts
 * type CardEvents = ElementEventMap<CardComponent>;
 * const listener = (event: CardEvents['closed']) => console.log(event.detail);
 * ```
 */
export type ElementEventMap<Element> = WithoutNames<HTMLElementEventMap, keyof DeclaredEventMap<Element>> & DeclaredEventMap<Element>;
