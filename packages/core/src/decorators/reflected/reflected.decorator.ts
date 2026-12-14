import { StructuralDirective } from '../../models/structural-directive/structural-directive';
import type { InputSignal } from '../../signals/types/input-signal.type';
import type { EventHost } from '../../types/event/event-host.type';
import type { HostAttributeMemberContext } from '../../types/host/host-attribute-member-context.type';
import { attributeNameOf, markReflected, namesStyling } from '../../utils/attribute-inputs/attribute-inputs.util';
import { inputOfAccessor } from '../../utils/input-registration/input-registration.util';
import { _reflectAttribute } from '../host-attribute/host-attribute.decorator';
import { DEV_MODE } from '../../utils/dev-mode/dev-mode.util';

/**
 * Decorator reflecting an input on an attribute of the host element, as `@HostAttribute` does. Written above the
 * `@Property` or `@Model` declaring the input.
 *
 * Without argument the attribute is named after the input, its alias or the name of its property in kebab-case
 * (`showValue` → `show-value`); a string names it. A boolean adds the attribute empty or removes it (`"true"` or
 * `"false"` on `aria-*` and the enumerated attributes), `null` and `undefined` remove it, any other value is written as
 * a string. The attribute writes the input only with `@Attribute`. A structural directive, which holds no element,
 * cannot reflect its inputs.
 *
 * @param name - The name of the attribute.
 * @returns The decorator of the accessor.
 * @throws If no `@Property` nor `@Model` is written below it, the name is empty or names the classes, the style or the
 *   parts, which `@HostAttribute` binds, or an attribute the browser runs, and, once an instance is created, if the class
 *   is a structural directive.
 *
 * @example
 * ```ts
 * // <ex-toggle locked> while locked() is true
 * \@Reflected()
 * \@Property(false)
 * accessor locked: InputSignal<boolean>;
 * ```
 */
export function Reflected(name?: string): <This extends EventHost, Value extends InputSignal<unknown, unknown>>(target: ClassAccessorDecoratorTarget<This, Value>, context: ClassAccessorDecoratorContext<This, Value>) => void {
  return (_target: unknown, context: ClassAccessorDecoratorContext<EventHost, unknown>): void => {
    const input = inputOfAccessor(context, 'Reflected');
    const { property } = input;
    const attribute = attributeNameOf(name, property, input.alias);
    // The checks of the declaration run in development only: a mistake of the code, which the first run shows
    if (DEV_MODE && namesStyling(attribute)) {
      throw new Error(`@Reflected on ${property} reflects the input on "${attribute}": it names an attribute, while the classes, the style and the parts are bound with @HostAttribute`);
    }

    _reflectAttribute(attribute, context as HostAttributeMemberContext);
    input.reflected = attribute;
    if (input.attribute === attribute) {
      markReflected(context.metadata, attribute);
    }

    context.addInitializer(function (this: EventHost | StructuralDirective): void {
      if (DEV_MODE && this instanceof StructuralDirective) {
        throw new Error(`@Reflected on ${property} of ${this.constructor.name} reflects the input on "${attribute}": a structural directive holds no element to write the attribute on`);
      }
    });
  };
}
