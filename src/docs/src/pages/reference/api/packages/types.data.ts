import type { ApiPackage } from '../api.data';
import { ABSTRACT_CONSTRUCTOR, ACCESSOR_DECORATOR, ASYNC_FUNCTION, BEAUTIFY, CLASS_DECORATOR, CONSTRUCTOR, CONTAINS_CHAR, DECORATOR_METADATA_CONTEXT, DICTIONARY, FIELD_DECORATOR, FUNCTION, GETTER_DECORATOR, LITERAL_UNION, LITERAL_UNION_ALTERNATIVES, METHOD_DECORATOR, MUTABLE, POSITIVE_INTEGER, REQUIRE_ONE, SETTER_DECORATOR, TUPLE_OF_LENGTH } from './types.snippets';

/**
 * The symbols of `@xaendar/types`.
 */
export const TYPES_API: ApiPackage = {
  name: '@xaendar/types',
  symbols: [
    {
      name: 'Beautify',
      kind: 'type',
      signature: `type Beautify<T extends Object> = {
  [K in keyof T]: T[K]
} & {};`,
      usage: [{ key: 'reading', snippets: [BEAUTIFY] }]
    },
    {
      name: 'AbstractConstructor',
      kind: 'type',
      signature: `type AbstractConstructor<
  T extends object = object,
  Statics extends object = object
> = (abstract new (...args: any[]) => T) & { [Key in keyof Statics]: Statics[Key] } & {
  prototype: NotInferred<T>
};`,
      members: [
        { name: 'T', group: 'parameters', signature: 'T extends object = object' },
        { name: 'Statics', group: 'parameters', signature: 'Statics extends object = object' }
      ],
      usage: [{ key: 'abstractClasses', snippets: [ABSTRACT_CONSTRUCTOR] }]
    },
    {
      name: 'Constructor',
      kind: 'type',
      signature: `type Constructor<
  T extends object = object,
  Statics extends object = object
> = (new (...args: any[]) => T) & { [Key in keyof Statics]: Statics[Key] } & {
  prototype: NotInferred<T>
};`,
      members: [
        { name: 'T', group: 'parameters', signature: 'T extends object = object' },
        { name: 'Statics', group: 'parameters', signature: 'Statics extends object = object' }
      ],
      usage: [{ key: 'creatingInstances', snippets: [CONSTRUCTOR] }]
    },
    {
      name: 'ContainsChar',
      kind: 'type',
      signature: `type ContainsChar<
  String extends string,
  Contains extends string
> =
  String extends \`\${infer First}\${infer Rest}\`
    ? First extends Contains
      ? true
      : ContainsChar<Rest, Contains>
    : false;`,
      usage: [{ key: 'rejectingLiterals', snippets: [CONTAINS_CHAR] }]
    },
    {
      name: 'ClassAccessorDecoratorValue',
      kind: 'type',
      signature: `type ClassAccessorDecoratorValue<Field = unknown> = {
  get(this: unknown): Field;
  set(this: unknown, value: Field): void;
};`,
      usage: [{ key: 'originalSetter', snippets: [ACCESSOR_DECORATOR] }]
    },
    {
      name: 'AccessorDecorator',
      kind: 'type',
      signature: `type AccessorDecorator<
  Class extends object,
  Value = unknown,
  Metadata extends object = DecoratorMetadataObject,
  SetValue = Value
> = (value: ClassAccessorDecoratorValue<Value>, context: DecoratorMetadataContext<ClassAccessorDecoratorContext<Class, Value>, Metadata>) => {
  get?(this: Class): Value;
  set?(this: Class, value: SetValue): void;
  init?(this: Class, initialValue: Value): Value;
} | void;`,
      members: [
        { name: 'Class', group: 'parameters', signature: 'Class extends object' },
        { name: 'Value', group: 'parameters', signature: 'Value = unknown' },
        { name: 'Metadata', group: 'parameters', signature: 'Metadata extends object = DecoratorMetadataObject' },
        { name: 'SetValue', group: 'parameters', signature: 'SetValue = Value' }
      ],
      usage: [{ key: 'writing', snippets: [ACCESSOR_DECORATOR] }]
    },
    {
      name: 'ClassDecorator',
      kind: 'type',
      signature: `type ClassDecorator<
  T extends Object,
  Statics extends { [key: string]: any } = { [key: string]: any },
  Metadata extends object = DecoratorMetadataObject
> = (klass: Constructor<T, Statics>, context: DecoratorMetadataContext<ClassDecoratorContext<Constructor<T, Statics>>, Metadata>) => void;`,
      members: [
        { name: 'T', group: 'parameters', signature: 'T extends Object' },
        { name: 'Statics', group: 'parameters', signature: 'Statics extends { [key: string]: any } = { [key: string]: any }' },
        { name: 'Metadata', group: 'parameters', signature: 'Metadata extends object = DecoratorMetadataObject' }
      ],
      usage: [{ key: 'registering', snippets: [CLASS_DECORATOR] }]
    },
    {
      name: 'DecoratorMetadataContext',
      kind: 'type',
      signature: `type DecoratorMetadataContext<
  Context extends { metadata: DecoratorMetadata },
  Metadata extends object = DecoratorMetadataObject
> = Context extends unknown ? Omit<Context, 'metadata'> & {
  metadata: Partial<Metadata> | Extract<DecoratorMetadata, undefined>
} : never;`,
      members: [
        { name: 'Context', group: 'parameters', signature: 'Context extends { metadata: DecoratorMetadata }' },
        { name: 'Metadata', group: 'parameters', signature: 'Metadata extends object = DecoratorMetadataObject' }
      ],
      usage: [{ key: 'typing', snippets: [DECORATOR_METADATA_CONTEXT] }]
    },
    {
      name: 'FieldDecorator',
      kind: 'type',
      signature: `type FieldDecorator<
  Class extends Object,
  Field,
  ReturnType = Field,
  Metadata extends object = DecoratorMetadataObject
> = (field: undefined, context: DecoratorMetadataContext<ClassFieldDecoratorContext<Class, Field>, Metadata>) => ((this: Class, value: Field) => ReturnType) | void;`,
      members: [
        { name: 'Class', group: 'parameters', signature: 'Class extends Object' },
        { name: 'Field', group: 'parameters', signature: 'Field' },
        { name: 'ReturnType', group: 'parameters', signature: 'ReturnType = Field' },
        { name: 'Metadata', group: 'parameters', signature: 'Metadata extends object = DecoratorMetadataObject' }
      ],
      usage: [{ key: 'transforming', snippets: [FIELD_DECORATOR] }]
    },
    {
      name: 'GetterDecorator',
      kind: 'type',
      signature: `type GetterDecorator<
  Class extends Object,
  Value,
  Metadata extends object = DecoratorMetadataObject
> = (value: (this: Class) => Value, context: DecoratorMetadataContext<ClassGetterDecoratorContext<Class, Value>, Metadata>) => ((this: Class) => Value) | void;`,
      members: [
        { name: 'Class', group: 'parameters', signature: 'Class extends Object' },
        { name: 'Value', group: 'parameters', signature: 'Value' },
        { name: 'Metadata', group: 'parameters', signature: 'Metadata extends object = DecoratorMetadataObject' }
      ],
      usage: [{ key: 'replacing', snippets: [GETTER_DECORATOR] }]
    },
    {
      name: 'MethodDecorator',
      kind: 'type',
      signature: `type MethodDecorator<
  T extends Object,
  Method extends Function,
  Metadata extends object = DecoratorMetadataObject
> = (value: Method, context: DecoratorMetadataContext<ClassMethodDecoratorContext<T, Method>, Metadata>) => Method | void;`,
      members: [
        { name: 'T', group: 'parameters', signature: 'T extends Object' },
        { name: 'Method', group: 'parameters', signature: 'Method extends Function' },
        { name: 'Metadata', group: 'parameters', signature: 'Metadata extends object = DecoratorMetadataObject' }
      ],
      usage: [{ key: 'wrapping', snippets: [METHOD_DECORATOR] }]
    },
    {
      name: 'SetterDecorator',
      kind: 'type',
      signature: `type SetterDecorator<
  Class extends Object,
  Value,
  Metadata extends object = DecoratorMetadataObject
> = (value: (this: Class, value: Value) => void, context: DecoratorMetadataContext<ClassSetterDecoratorContext<Class, Value>, Metadata>) => ((this: Class, value: Value) => void) | void;`,
      members: [
        { name: 'Class', group: 'parameters', signature: 'Class extends Object' },
        { name: 'Value', group: 'parameters', signature: 'Value' },
        { name: 'Metadata', group: 'parameters', signature: 'Metadata extends object = DecoratorMetadataObject' }
      ],
      usage: [{ key: 'replacing', snippets: [SETTER_DECORATOR] }]
    },
    {
      name: 'Dictionary',
      kind: 'type',
      signature: `type Dictionary<Key extends string | number | symbol, Value = string> = {
  [K in Key]?: Value
};`,
      usage: [{ key: 'optionalKeys', snippets: [DICTIONARY] }]
    },
    {
      name: 'AsyncFunction',
      kind: 'type',
      signature: `type AsyncFunction<
  Arguments extends any[] = any[],
  ReturnType = void
> = (...args: Arguments) => Promise<ReturnType>;`,
      usage: [{ key: 'typing', snippets: [ASYNC_FUNCTION] }]
    },
    {
      name: 'Function',
      kind: 'type',
      signature: `type Function<
  Arguments extends any[] = any[],
  ReturnType = void
> = (...args: Arguments) => ReturnType;`,
      usage: [{ key: 'building', snippets: [FUNCTION] }]
    },
    {
      name: 'NoArgsAsyncFunction',
      kind: 'type',
      signature: 'type NoArgsAsyncFunction<ReturnType = void> = () => Promise<ReturnType>;'
    },
    {
      name: 'NoArgsFunction',
      kind: 'type',
      signature: 'type NoArgsFunction<ReturnType = void> = () => ReturnType;'
    },
    {
      name: 'NoArgsAsyncVoidFunction',
      kind: 'type',
      signature: 'type NoArgsAsyncVoidFunction = () => Promise<void>;'
    },
    {
      name: 'NoArgsVoidFunction',
      kind: 'type',
      signature: 'type NoArgsVoidFunction = () => void;'
    },
    {
      name: 'VoidAsyncFunction',
      kind: 'type',
      signature: 'type VoidAsyncFunction<Arguments extends any[] = any[]> = (...args: Arguments) => Promise<void>;'
    },
    {
      name: 'VoidFunction',
      kind: 'type',
      signature: 'type VoidFunction<Arguments extends any[] = any[]> = (...args: Arguments) => void;'
    },
    {
      name: 'LiteralUnion',
      kind: 'type',
      signature: 'type LiteralUnion<Literal extends string> = Literal | (string & {});',
      members: [
        { name: 'Literal', group: 'parameters', signature: 'Literal extends string' }
      ],
      usage: [
        { key: 'suggesting', snippets: [LITERAL_UNION] },
        { key: 'choosing', snippets: [LITERAL_UNION_ALTERNATIVES] }
      ]
    },
    {
      name: 'Mutable',
      kind: 'type',
      signature: `type Mutable<T extends Object> = {
  -readonly [P in keyof T]: T[P];
};`,
      usage: [{ key: 'building', snippets: [MUTABLE] }]
    },
    {
      name: 'PositiveInteger',
      kind: 'type',
      signature: `type PositiveInteger<Value extends number> =
  Value extends unknown
    ? ContainsChar<\`\${Value}\`, '-' | '.'> extends true
      ? never
      : Value
    : never;`,
      usage: [{ key: 'checkingACount', snippets: [POSITIVE_INTEGER] }]
    },
    {
      name: 'RequireOne',
      kind: 'type',
      signature: `type RequireOne<T extends Object, Keys extends KeysOf<T> = KeysOf<T>> =
  {
    [K in Keys]: T extends unknown
      ? K extends keyof T
        ? Omit<T, Keys> &
          Required<Pick<T, K>> &
          Partial<Pick<T, Exclude<Keys & keyof T, K>>>
        : never
      : never
  }[Keys] & {};`,
      members: [
        { name: 'T', group: 'parameters', signature: 'T extends Object' },
        { name: 'Keys', group: 'parameters', signature: 'Keys extends KeysOf<T> = KeysOf<T>' }
      ],
      usage: [{ key: 'requiringOne', snippets: [REQUIRE_ONE] }]
    },
    {
      name: 'TupleOfLength',
      kind: 'type',
      signature: `type TupleOfLength<
  Length extends number,
  TupleType = number,
  Acc extends TupleType[] = []
> = Length extends PositiveInteger<Length>
      ? \`\${number}\` extends \`\${Length}\`
        ? TupleType[]
        : Acc['length'] extends Length
          ? Acc
          : TupleOfLength<Length, TupleType, [...Acc, TupleType]>
      : never;`,
      usage: [{ key: 'fixedLength', snippets: [TUPLE_OF_LENGTH] }]
    }
  ]
};
