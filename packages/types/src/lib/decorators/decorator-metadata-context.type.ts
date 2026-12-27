/**
 * Represents the context of a TC39 stage-3 decorator whose `metadata` has the shape the decorators of the class store in
 * it, instead of the untyped `DecoratorMetadataObject`.
 *
 * The metadata is `Partial`: while the class is being decorated it holds only what the decorators applied so far
 * stored, and the metadata of a subclass starts from the one of its parent class.
 *
 * With a `lib` lacking `esnext.decorators`, which `ESNext` includes, it may be `undefined`, as TypeScript declares it
 * there: a type refusing it would make every decorator inapplicable.
 *
 * Each context of a union is replaced on its own, so that `context.kind` still tells them apart.
 *
 * @template Context - The context of the decorator, such as `ClassFieldDecoratorContext<Class, Value>`, or a union of them.
 * @template Metadata - The shape of the metadata. Defaults to `DecoratorMetadataObject`.
 */
export type DecoratorMetadataContext<
  Context extends { metadata: DecoratorMetadata },
  Metadata extends object = DecoratorMetadataObject
> = Context extends unknown ? Omit<Context, 'metadata'> & {
  /**
   * The metadata of the class being decorated.
   */
  metadata: Partial<Metadata> | Extract<DecoratorMetadata, undefined>
} : never;
