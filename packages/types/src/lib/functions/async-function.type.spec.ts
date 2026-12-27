import { describe, expectTypeOf, it } from 'vitest';
import type { AsyncFunction } from './async-function.type';

/**
 * What the functions of the specs load.
 */
type User = { name: string };

/**
 * Wraps a function, calling it again once when it fails.
 *
 * @param run - The function.
 * @returns A function of the same type.
 */
function retry<Arguments extends unknown[], Result>(run: AsyncFunction<Arguments, Result>): AsyncFunction<Arguments, Result> {
  return async (...args) => {
    try {
      return await run(...args);
    } catch {
      return run(...args);
    }
  };
}

describe('AsyncFunction', () => {
  it('takes the arguments of the tuple and returns a promise', () => {
    expectTypeOf<AsyncFunction<[id: number], User>>().toEqualTypeOf<(id: number) => Promise<User>>();
    expectTypeOf<AsyncFunction>().returns.toEqualTypeOf<Promise<void>>();
    expectTypeOf<Parameters<AsyncFunction>[number]>().toBeAny();
  });

  it('is returned by a generic function', () => {
    expectTypeOf(retry(async (id: number): Promise<User> => ({ name: `${id}` }))).toEqualTypeOf<(id: number) => Promise<User>>();
  });

  it('is called with any member of a union of arguments', () => {
    const find: AsyncFunction<[id: number] | [name: string, exact: boolean], User> = async (...args) => ({ name: args.join(' ') });

    expectTypeOf(find(1)).toEqualTypeOf<Promise<User>>();
    expectTypeOf(find('ada', true)).toEqualTypeOf<Promise<User>>();
    // @ts-expect-error a name needs its second argument
    expectTypeOf(find('ada')).toEqualTypeOf<Promise<User>>();
  });
});
