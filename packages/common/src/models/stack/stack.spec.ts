import { beforeEach, describe, expect, it } from 'vitest';
import { Stack } from './stack';

describe('Stack', () => {
  let stack: Stack<number>;

  beforeEach(() => {
    stack = new Stack<number>();
  });

  describe('initial state', () => {
    it('should have length 0', () => {
      expect(stack.length).toBe(0);
    });

    it('should have empty values', () => {
      expect(stack.values).toEqual([]);
    });
  });

  describe('push', () => {
    it('should increase the length by 1', () => {
      stack.push(1);
      expect(stack.length).toBe(1);
    });

    it('should return the new length', () => {
      expect(stack.push(1)).toBe(1);
      expect(stack.push(2)).toBe(2);
    });

    it('should put the element on top', () => {
      stack.push(10);
      expect(stack.at(-1)).toBe(10);
    });

    it('should stack elements in order (bottom to top)', () => {
      stack.push(1);
      stack.push(2);
      stack.push(3);
      expect(stack.values).toEqual([1, 2, 3]);
    });
  });

  describe('pop', () => {
    it('should return undefined on an empty stack', () => {
      expect(stack.pop()).toBeUndefined();
    });

    it('should return the last pushed element', () => {
      stack.push(1);
      stack.push(2);
      expect(stack.pop()).toBe(2);
    });

    it('should decrease the length by 1', () => {
      stack.push(1);
      stack.push(2);
      stack.pop();
      expect(stack.length).toBe(1);
    });

    it('should remove the top element', () => {
      stack.push(1);
      stack.push(2);
      stack.pop();
      expect(stack.values).toEqual([1]);
    });
  });

  describe('at', () => {
    beforeEach(() => {
      [10, 20, 30].forEach(element => stack.push(element));
    });

    it('should read the elements from the bottom', () => {
      expect([stack.at(0), stack.at(1), stack.at(2)]).toEqual([10, 20, 30]);
    });

    it('should read the elements from the top with a negative index', () => {
      expect([stack.at(-1), stack.at(-3)]).toEqual([30, 10]);
    });

    it('should return undefined where there is no element', () => {
      expect([stack.at(3), stack.at(-4), new Stack().at(-1)]).toEqual([undefined, undefined, undefined]);
    });

    it('should leave the elements in the stack', () => {
      stack.at(-1);
      expect(stack.values).toEqual([10, 20, 30]);
    });
  });

  describe('values', () => {
    it('should return a shallow copy', () => {
      stack.push(1);
      const values = stack.values;
      values.push(99);
      expect(stack.length).toBe(1);
    });
  });

  describe('push/pop sequence', () => {
    it('should behave as LIFO', () => {
      stack.push(1);
      stack.push(2);
      stack.push(3);
      expect(stack.pop()).toBe(3);
      expect(stack.pop()).toBe(2);
      expect(stack.pop()).toBe(1);
      expect(stack.pop()).toBeUndefined();
    });
  });
});
