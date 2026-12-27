import { describe, expect, expectTypeOf, it } from 'vitest';
import type { MethodDecorator } from './method-decorator.type';

/**
 * A cart whose methods return values of different types.
 */
class Cart {
  /**
   * The products added.
   */
  private readonly _products: string[] = [];

  /**
   * Adds a product.
   */
  public add(product: string): void {
    this._products.push(product);
  }

  /**
   * Counts the products.
   */
  public count(): number {
    return this._products.length;
  }

  /**
   * Tells whether there is something to save.
   */
  public async save(): Promise<boolean> {
    return this._products.length > 0;
  }
}

/**
 * How TypeScript calls a decorator applied to a method of the cart.
 */
type Applied<Method extends (...args: any[]) => any> = (value: Method, context: ClassMethodDecoratorContext<Cart, Method>) => Method | void;

describe('MethodDecorator', () => {
  it('applies to any method with `(...args: any[]) => any`', () => {
    const calls: string[] = [];
    const Logged: MethodDecorator<object, (...args: any[]) => any> = (method, context) => function (this: unknown, ...args: unknown[]): unknown {
      calls.push(String(context.name));
      return method.apply(this, args);
    };

    expectTypeOf(Logged).toExtend<Applied<Cart['add']>>();
    expectTypeOf(Logged).toExtend<Applied<Cart['count']>>();
    expectTypeOf(Logged).toExtend<Applied<Cart['save']>>();
    const cart = new Cart();
    cart.add('apple');
    const count = Logged(cart.count, { name: 'count' } as ClassMethodDecoratorContext<object, (...args: any[]) => any>);
    expect(count?.call(cart)).toBe(1);
    expect(calls).toEqual(['count']);
  });

  it('does not apply to a method returning a value when its replacement returns `unknown`', () => {
    type LoggedUnknown = MethodDecorator<object, (...args: any[]) => unknown>;

    expectTypeOf<LoggedUnknown>().not.toExtend<Applied<Cart['count']>>();
  });
});
