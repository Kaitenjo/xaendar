import { describe, expect, expectTypeOf, it } from 'vitest';
import type { SetterDecorator } from './setter-decorator.type';

/**
 * How TypeScript calls a decorator applied to a setter receiving a type.
 */
type Applied<Value> = (value: (this: object, value: Value) => void, context: ClassSetterDecoratorContext<object, Value>) => ((this: object, value: Value) => void) | void;

/**
 * Trims the text a setter receives.
 */
const Trimmed: SetterDecorator<object, string> = setter => function (value) {
  setter.call(this, value.trim());
};

describe('SetterDecorator', () => {
  it('applies to a setter of its type, and to no other', () => {
    expectTypeOf(Trimmed).toExtend<Applied<string>>();
    expectTypeOf(Trimmed).not.toExtend<Applied<number>>();
    expectTypeOf(Trimmed).not.toExtend<Applied<'a' | 'b'>>();
    expectTypeOf(Trimmed).not.toExtend<Applied<string | undefined>>();
  });

  it('applies to any setter with `any`', () => {
    expectTypeOf<SetterDecorator<object, any>>().toExtend<Applied<string>>();
    expectTypeOf<SetterDecorator<object, any>>().toExtend<Applied<'a' | 'b'>>();
  });

  it('replaces the setter, with the same `this`', () => {
    const login = { name: '' };
    const setName = function (this: object, value: string): void {
      (this as typeof login).name = value;
    };

    const replacement = Trimmed(setName, { name: 'name' } as ClassSetterDecoratorContext<object, string>);
    replacement?.call(login, ' ada ');

    expect(login.name).toBe('ada');
  });
});
