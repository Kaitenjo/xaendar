import { describe, expectTypeOf, it } from 'vitest';
import type { DecoratorMetadataContext } from './decorator-metadata-context.type';

/**
 * The class whose members the decorators of the specs decorate.
 */
type Form = { name: string };

/**
 * What the decorators of the specs store about the class.
 */
type FormMetadata = { fields: string[] };

describe('DecoratorMetadataContext', () => {
  it('types the metadata, holding only what the decorators applied so far stored', () => {
    expectTypeOf<DecoratorMetadataContext<ClassFieldDecoratorContext<Form, string>, FormMetadata>['metadata']>().toEqualTypeOf<{ fields?: string[] }>();
    expectTypeOf<DecoratorMetadataContext<ClassFieldDecoratorContext<Form, string>>['metadata']>().toEqualTypeOf<Partial<DecoratorMetadataObject>>();
  });

  it('keeps the rest of the context', () => {
    type Context = ClassFieldDecoratorContext<Form, string>;

    expectTypeOf<Omit<DecoratorMetadataContext<Context, FormMetadata>, 'metadata'>>().toEqualTypeOf<Omit<Context, 'metadata'>>();
  });

  it('keeps the contexts of a union apart, which their kind tells', () => {
    type Context = DecoratorMetadataContext<ClassFieldDecoratorContext<Form, string> | ClassGetterDecoratorContext<Form, string>, FormMetadata>;

    expectTypeOf<Extract<Context, { kind: 'field' }>['access']>().toEqualTypeOf<ClassFieldDecoratorContext<Form, string>['access']>();
    expectTypeOf<Extract<Context, { kind: 'getter' }>['access']>().toEqualTypeOf<ClassGetterDecoratorContext<Form, string>['access']>();
    expectTypeOf<Context['metadata']>().toEqualTypeOf<{ fields?: string[] }>();
  });
});
