import type { ClassAccessorDecoratorValue } from './class-accessor-decorator-value.type';
import type { DecoratorMetadataContext } from './decorator-metadata-context.type';

/**
 * Represents a class accessor decorator function. It may return a replacement getter, setter or initializer,
 * or `void` to leave the accessor unchanged.
 *
 * @template Class - The class that owns the decorated accessor.
 * @template Value - The type of the accessor's value, the same for the original accessor and its replacement.
 * @template Metadata - The shape of the metadata of the class (see {@link DecoratorMetadataContext}).
 * @template SetValue - What the replacement setter receives, for one converting other types into `Value`. TypeScript
 * applies the decorator only when one of the two types is assignable to the other.
 */
export type AccessorDecorator<
  Class extends object,
  Value = unknown,
  Metadata extends object = DecoratorMetadataObject,
  SetValue = Value
> = (value: ClassAccessorDecoratorValue<Value>, context: DecoratorMetadataContext<ClassAccessorDecoratorContext<Class, Value>, Metadata>) => {
  /**
   * Replacement getter returning a value of `Value`.
   */
  get?(this: Class): Value;
  /**
   * Replacement setter accepting a value of `SetValue`.
   */
  set?(this: Class, value: SetValue): void;
  /**
   * Initializer called with the original field value; should return a `Value`.
   */
  init?(this: Class, initialValue: Value): Value;
} | void;
