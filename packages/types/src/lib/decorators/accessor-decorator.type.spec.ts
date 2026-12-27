import { describe, expectTypeOf, it } from 'vitest';
import type { AccessorDecorator } from './accessor-decorator.type';

/**
 * What TypeScript requires of a decorator applied to an accessor.
 *
 * @template Value - The type the accessor declares.
 */
type Applicable<Value> = (value: ClassAccessorDecoratorTarget<object, Value>, context: ClassAccessorDecoratorContext<object, Value>) => ClassAccessorDecoratorResult<object, Value> | void;

describe('AccessorDecorator', () => {
  it('applies to an accessor when its type and the one the setter receives are one assignable to the other', () => {
    expectTypeOf<AccessorDecorator<object, number>>().toExtend<Applicable<number>>();
    expectTypeOf<AccessorDecorator<object, number, DecoratorMetadataObject, number | string>>().toExtend<Applicable<number>>();
    expectTypeOf<AccessorDecorator<object, number | string, DecoratorMetadataObject, number>>().toExtend<Applicable<number | string>>();
    // @ts-expect-error neither of `boolean` and `number` is assignable to the other
    expectTypeOf<AccessorDecorator<object, number, DecoratorMetadataObject, boolean>>().toExtend<Applicable<number>>();
  });
});
