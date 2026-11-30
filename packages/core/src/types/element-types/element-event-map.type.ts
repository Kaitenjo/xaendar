import type { ModelChangeName } from '../create-component/model-change-name.type';
import type { ModelChangeValue } from '../create-component/model-change-value.type';
import type { OutputDetail } from '../create-component/output-detail.type';
import type { OutputName } from '../create-component/output-name.type';

/**
 * The events of the element of a component, by name, as `addEventListener` receives them: the native events of an
 * element (`HTMLElementEventMap`), a `CustomEvent` for each `@Event` of the class, its `detail` the value emitted, and a
 * `CustomEvent` for the change event of each `@Model` (`<name>Change`), its `detail` the new value.
 *
 * Every class extending `CustomElement` types its `addEventListener` and `removeEventListener` with it, so that
 * `card.addEventListener('closed', event => event.detail)` knows the `detail`; JSX and Vue declarations read it too.
 *
 * @template Element - The class of the component.
 *
 * @example
 * ```ts
 * type CardEvents = ElementEventMap<CardComponent>;
 * const listener = (event: CardEvents['closed']) => console.log(event.detail);
 * ```
 */
export type ElementEventMap<Element> = HTMLElementEventMap
  & { [Name in keyof Element as OutputName<Element, Name>]: CustomEvent<OutputDetail<Element[Name]>> }
  & { [Event in ModelChangeName<Element, keyof Element>]: CustomEvent<ModelChangeValue<Element, Event>> };
