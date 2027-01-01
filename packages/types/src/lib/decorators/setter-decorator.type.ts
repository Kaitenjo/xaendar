import type { DecoratorMetadataContext } from './decorator-metadata-context.type';

/**
 * Represents a TC39 stage-3 class setter decorator function.
 *
 * Receives the original setter and its decorator context, and may return a
 * replacement setter or `void` to leave the original unchanged.
 *
 * @template Class - The class that owns the decorated setter.
 * @template Value - The type the setter receives. When the getter of the property returns another type, TypeScript checks the
 *   decorator with the one of the getter.
 * @template Metadata - The shape of the metadata of the class (see {@link DecoratorMetadataContext}).
 */
export type SetterDecorator<
  Class extends Object,
  Value,
  Metadata extends object = DecoratorMetadataObject
> = (value: (this: Class, value: Value) => void, context: DecoratorMetadataContext<ClassSetterDecoratorContext<Class, Value>, Metadata>) => ((this: Class, value: Value) => void) | void;
