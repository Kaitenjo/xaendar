import { INITIALIZE, INTERNAL_APPLY_ATTRIBUTE_INPUTS } from '../../costants';
import type { InputSignal } from '../../signals/types/input-signal.type';
import type { BindingHost } from '../../types/binding-host.type';
import type { AttributeAccessor } from '../../types/property/attribute-accessor.type';
import type { WebComponentMetadata } from '../../types/web-component/web-component-metadata.type';
import { _applyAttributeInputs, attributeNameOf, keepPreUpgradeValue, namesStyling, registerAttributeInput } from '../../utils/attribute-inputs/attribute-inputs.util';
import { inputOfAccessor } from '../../utils/input-registration/input-registration.util';
import { DEV_MODE } from '../../utils/dev-mode/dev-mode.util';

/**
 * Decorator letting an attribute of the element of a component write an input, as the attributes of a native element
 * write its properties. Written above the `@Property` or `@Model` declaring the input.
 *
 * Without argument the attribute is named after the input, its alias or the name of its property in kebab-case
 * (`showValue` → `show-value`); a string names it, in lowercase as an HTML document writes it; a function names it so
 * and converts its text into the value the input takes. Without a function the text is converted from the type of the
 * default value: a boolean is `true` while the attribute is present, whatever its text, a number is `Number(text)`, a
 * string the text itself; an input without such a default, or with a `transform`, needs the function. A removed
 * attribute resets the input to its default. The last write wins, the attribute or the property; a value assigned to the
 * property while the element waits for its class wins over the attribute the element is upgraded with. Only a component
 * reads it, as `observedAttributes`: the inputs of a directive are bound by the templates.
 *
 * @param option - The name of the attribute, or the function converting its text.
 * @returns The decorator of the accessor.
 * @throws If no `@Property` nor `@Model` is written below it, the name names the classes, the style or the parts, or the
 *   conversion cannot be deduced, and, once an instance is created, if the class is not a component.
 *
 * @example
 * ```ts
 * // <ex-meter value="3"> in any HTML sets value() to 3
 * \@Attribute()
 * \@Property(0)
 * accessor value: InputSignal<number>;
 *
 * \@Attribute(value => new Date(value))
 * \@Property<InputSignal<Date | null>>(null)
 * accessor since: InputSignal<Date | null>;
 * ```
 */
export function Attribute<Incoming = never>(option?: string | ((value: string) => Incoming)): <This extends BindingHost, Value extends InputSignal<unknown, unknown>>(target: ClassAccessorDecoratorTarget<This, Value>, context: ClassAccessorDecoratorContext<This, AttributeAccessor<Value, Incoming>>) => Pick<ClassAccessorDecoratorResult<This, AttributeAccessor<Value, Incoming>>, 'init'> {
  return <This extends BindingHost, Value>(_target: unknown, context: ClassAccessorDecoratorContext<This, Value>): Pick<ClassAccessorDecoratorResult<This, Value>, 'init'> => {
    const input = inputOfAccessor(context, 'Attribute');
    const { property } = input;
    const name = attributeNameOf(option, property, input.alias);
    // The checks of the declaration run in development only: a mistake of the code, which the first run shows
    if (DEV_MODE && namesStyling(name)) {
      throw new Error(`@Attribute on ${property} is written by the attribute "${name}": the classes, the style and the parts are not the attribute of an input`);
    }

    const metadata = context.metadata as Partial<WebComponentMetadata>;
    registerAttributeInput(metadata, property, name, option, input.defaultType, input.transforms, input.reflected === name);
    input.attribute = name;
    metadata[INTERNAL_APPLY_ATTRIBUTE_INPUTS] = _applyAttributeInputs;
    context.addInitializer(function (this: BindingHost): void {
      if (DEV_MODE && !(INITIALIZE in this)) {
        throw new Error(`@Attribute on ${property} of ${this.constructor.name} is written by the attribute "${name}": only a component hears its attributes, while the inputs of a directive are bound by the templates`);
      }
    });

    return {
      // Runs before the `init` of the @Property or @Model written below, which takes the own property away
      init(this: This, value: Value): Value {
        keepPreUpgradeValue(this as unknown as Element, property, name);

        return value;
      }
    };
  };
}
