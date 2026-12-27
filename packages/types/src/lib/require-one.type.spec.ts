import { describe, expectTypeOf, it } from 'vitest';
import type { RequireOne } from './require-one.type';

/**
 * How to find a user, by id or by email.
 */
type Search = { id?: number; email?: string };

/**
 * A filter of one kind or another, each with its own options.
 */
type Filter = { kind: 'user'; name?: string; email?: string } | { kind: 'order'; code?: number } | { kind: 'all' };

/**
 * A filter with at least one of the options of its kind.
 */
type FilterWithOption = RequireOne<Filter, 'name' | 'email' | 'code'>;

describe('RequireOne', () => {
  it('asks for at least one of the keys', () => {
    expectTypeOf<{ id: number }>().toExtend<RequireOne<Search>>();
    expectTypeOf<{ id: number; email: string }>().toExtend<RequireOne<Search>>();
    expectTypeOf<{ id?: number }>().not.toExtend<RequireOne<Search>>();
    expectTypeOf<undefined>().not.toExtend<RequireOne<Search>>();
  });

  it('leaves the keys not listed as they are', () => {
    expectTypeOf<{ id: number; page: number }>().toExtend<RequireOne<Search & { page: number }, 'id' | 'email'>>();
    expectTypeOf<{ id: number }>().not.toExtend<RequireOne<Search & { page: number }, 'id' | 'email'>>();
  });

  it('asks each member of a union for one of its own keys', () => {
    expectTypeOf<{ kind: 'user'; name: string }>().toExtend<FilterWithOption>();
    expectTypeOf<{ kind: 'order'; code: number }>().toExtend<FilterWithOption>();
    expectTypeOf<{ kind: 'user' }>().not.toExtend<FilterWithOption>();
    expectTypeOf<{ kind: 'user'; code: number }>().not.toExtend<FilterWithOption>();
  });

  it('accepts no object of a member having none of the keys', () => {
    expectTypeOf<{ kind: 'all' }>().not.toExtend<FilterWithOption>();
  });

  it('accepts the options of each member of a union when no key is listed', () => {
    expectTypeOf<{ kind: 'user'; name: string }>().toExtend<RequireOne<Filter>>();
    expectTypeOf<{ kind: 'order'; code: number }>().toExtend<RequireOne<Filter>>();
  });

  it('refuses a key no member has', () => {
    // @ts-expect-error no member has the key `nome`
    expectTypeOf<RequireOne<Filter, 'nome'>>().toBeNever();
  });

  it('takes a key of the constraint of a type parameter', () => {
    const idOf = <T extends Search>(search: RequireOne<T, 'id'>): T['id'] => search.id;

    expectTypeOf(idOf<Search>).returns.toEqualTypeOf<number | undefined>();
  });

  it('is a partial object of a type parameter, not a whole one', () => {
    const changesOf = <T extends Search>(patch: RequireOne<T>): Partial<T> => patch;
    // @ts-expect-error the other keys of `T` may be missing
    const wholeOf = <T extends Search>(patch: RequireOne<T>): T => patch;

    expectTypeOf(changesOf<Search>).returns.toEqualTypeOf<Partial<Search>>();
    expectTypeOf(wholeOf<Search>).returns.toEqualTypeOf<Search>();
  });
});
