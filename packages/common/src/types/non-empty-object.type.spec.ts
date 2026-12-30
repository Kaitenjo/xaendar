import { describe, expectTypeOf, it } from 'vitest';
import type { NonEmptyObject } from './non-empty-object.type';

/**
 * How to find a user, by id or by email.
 */
type Search = { id?: number; email?: string };

describe('NonEmptyObject', () => {
  it('asks for one of the keys when all are optional', () => {
    expectTypeOf<{ id: number }>().toExtend<NonEmptyObject<Search>>();
    expectTypeOf<{ id: number; email: string }>().toExtend<NonEmptyObject<Search>>();
    expectTypeOf<{ id?: number }>().not.toExtend<NonEmptyObject<Search>>();
    expectTypeOf<NonEmptyObject<Search>>().toExtend<Search>();
  });

  it('leaves a type with a required key, or with an index signature, as it is', () => {
    expectTypeOf<NonEmptyObject<Search & { page: number }>>().toEqualTypeOf<Search & { page: number }>();
    expectTypeOf<NonEmptyObject<Record<string, number>>>().toEqualTypeOf<Record<string, number>>();
    expectTypeOf<NonEmptyObject<string[]>>().toEqualTypeOf<string[]>();
  });

  it('leaves a type with no key known as it is', () => {
    expectTypeOf<NonEmptyObject<object>>().toEqualTypeOf<object>();
  });

  it('takes each member of a union on its own', () => {
    expectTypeOf<{ id: number }>().toExtend<NonEmptyObject<Search | { code: string }>>();
    expectTypeOf<{ code: string }>().toExtend<NonEmptyObject<Search | { code: string }>>();
    expectTypeOf<{ page: number }>().not.toExtend<NonEmptyObject<Search | { code: string }>>();
  });
});
