import { describe, expect, it } from 'vitest';
import { classOf } from './class-of.util';

describe('classOf()', () => {
  it('returns the class of an instance, whatever hides its constructor', () => {
    class A { }
    class B extends A { }
    const instance = Object.defineProperty(new B(), 'constructor', { value: {} });

    expect(classOf(instance)).toBe(B);
    expect(classOf(new A())).toBe(A);
  });
});
