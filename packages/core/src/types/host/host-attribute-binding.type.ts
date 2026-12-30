import type { EventHost } from '../event/event-host.type';
import type { StyleParser } from '../styling/style-parser.type';

/**
 * An attribute, the classes, the style or the parts a web component or a custom directive binds on its host element,
 * declared by `@HostAttribute`.
 */
export type HostAttributeBinding = {
  /**
   * The name of the attribute, of the class, of the style property, as CSS writes it, or of the part: empty for the
   * string of `class`, of `style` or of `part` (`@HostAttribute('class')`).
   */
  readonly name: string,
  /**
   * What the binding writes: an attribute, the classes (`class`, `class.name`), the style (`style`, `style.name`), or
   * the parts (`part`, `part.name`).
   */
  readonly kind: 'attribute' | 'class' | 'style' | 'part',
  /**
   * The unit appended to the value of a style property, e.g. `px` in `style.width.px`, if any.
   */
  readonly unit?: string,
  /**
   * Parses the declarations of the string of `style` (`@HostAttribute('style')`), see `StyleParser`. Left out for the
   * other bindings, so that only a host binding a style string links the parser.
   */
  readonly parse?: StyleParser,
  /**
   * Checks the value of an attribute that may hold URLs (`checkHostUrl`), which it gives back, `null` for a URL left out.
   * Left out for an attribute holding none on any element, so that only a host binding a URL links the checks.
   *
   * @param element - The host element.
   * @param name - The name of the attribute.
   * @param value - The value the member gives.
   */
  readonly check?: (element: Element, name: string, value: unknown) => unknown,
  /**
   * What identifies the member decorated, its name or, private, a symbol of its own: a subclass decorating its override
   * alike replaces the binding of its parent, which would read the override too.
   */
  readonly member: string | symbol,
  /**
   * Reads the decorated member of an instance: a field, a getter or an accessor.
   */
  readonly read: (owner: EventHost) => unknown
};
