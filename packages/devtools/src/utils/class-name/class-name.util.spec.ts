import { describe, expect, it } from 'vitest';
import { classNameOf } from './class-name.util';

class Cart { }

class Named {
  public static get [String('name')](): number {
    return 5;
  }
}

describe('classNameOf()', () => {
  it('gives the name of the class, none for an object without one', () => {
    expect([new Cart(), {}, Object.create(null), Object.create(Object.create(null) as object), new Named()].map(value => classNameOf(value as object)))
      .toEqual(['Cart', 'Object', undefined, undefined, undefined]);
  });
});
