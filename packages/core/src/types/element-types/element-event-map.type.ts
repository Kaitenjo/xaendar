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
 * N.B. Deliberate, for speed: the members of `HTMLElement` are left out before any is looked at. TypeScript evaluates this
 * type for every class compared with `HTMLElement` (each decorator does it), and looking at its 330 members took a third of
 * the type-check of a build. Do not map over every key of the class. An output never has the name of one, which TypeScript
 * rejects; a model having it replaces a method of the element (`click`), and its event of change has the type of any other.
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
  & { [Name in Exclude<keyof Element, keyof HTMLElement> as OutputName<Element, Name>]: CustomEvent<OutputDetail<Element[Name]>> }
  & { [Event in ModelChangeName<Element, Exclude<keyof Element, keyof HTMLElement>>]: CustomEvent<ModelChangeValue<Element, Event>> };
