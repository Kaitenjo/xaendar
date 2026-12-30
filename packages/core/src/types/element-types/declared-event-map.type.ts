import type { ModelChangeName } from '../create-component/model-change-name.type';
import type { ModelChangeValue } from '../create-component/model-change-value.type';
import type { OutputDetail } from '../create-component/output-detail.type';
import type { OutputName } from '../create-component/output-name.type';

/**
 * The events the class of a component declares, by name: a `CustomEvent` for each `@Event`, its `detail` the value
 * emitted, and one for the change event of each `@Model` (`<name>Change`), its `detail` the new value.
 *
 * N.B. Deliberate, for speed: the members of `HTMLElement` are left out before any is looked at. TypeScript evaluates this
 * type for every class compared with `HTMLElement` (each decorator does it), and looking at its 330 members took a third of
 * the type-check of a build. Do not map over every key of the class. An output never has the name of one, which TypeScript
 * rejects; a model having it replaces a method of the element (`click`), and its event of change has the type of any other.
 *
 * @template Element - The class of the component.
 */
export type DeclaredEventMap<Element> =
  & { [Name in Exclude<keyof Element, keyof HTMLElement> as OutputName<Element, Name>]: CustomEvent<OutputDetail<Element[Name]>> }
  & { [Event in ModelChangeName<Element, Exclude<keyof Element, keyof HTMLElement>>]: CustomEvent<ModelChangeValue<Element, Event>> };
