import { describe, expect, expectTypeOf, it } from 'vitest';
import type { FieldDecorator } from './field-decorator.type';

/**
 * A form whose fields start with its prefix.
 */
class Form {
  /**
   * What the fields start with.
   */
  public prefix = 'user-';
}

/**
 * Starts a field with the prefix of its form.
 */
const Prefixed: FieldDecorator<Form, string> = () => function (value) {
  return this.prefix + value;
};

describe('FieldDecorator', () => {
  it('gives its initializer the instance as `this`', () => {
    const initialize = Prefixed(undefined, {} as ClassFieldDecoratorContext<Form, string>);

    expectTypeOf<ThisParameterType<Exclude<typeof initialize, void>>>().toEqualTypeOf<Form>();
    expect(initialize?.call(new Form(), 'name')).toBe('user-name');
  });

  it('applies to the fields of a subclass', () => {
    type LoginForm = Form & { login: string };

    expectTypeOf(Prefixed).toExtend<(value: undefined, context: ClassFieldDecoratorContext<LoginForm, string>) => ((this: LoginForm, value: string) => string) | void>();
  });
});
