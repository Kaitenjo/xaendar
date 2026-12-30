import type { IsAny } from '../create-component/is-any.type';
import type { InputSignal } from '../../signals/types/input-signal.type';

/**
 * The inputs of the element of a component as code outside the templates sets them: by the name of their property,
 * never by alias, each with the type of the values it accepts (before its `transform`), all optional. Assigning one of
 * them to the element writes the input, as React 19 does for the properties of a custom element.
 *
 * The declarations a library generates for JSX and Vue (see `buildLibrary`) type the props of its elements with it.
 *
 * @template Element - The class of the component.
 *
 * @example
 * ```ts
 * const props: ElementProperties<CardComponent> = { title: 'Orders', size: 3 };
 * ```
 */
export type ElementProperties<Element> = {
  -readonly [Name in keyof Element as Name extends string
    ? IsAny<Element[Name]> extends true ? never : Element[Name] extends InputSignal ? Name : never
    : never]?: Element[Name] extends InputSignal<unknown, infer IncomingValue> ? IncomingValue : never
};
