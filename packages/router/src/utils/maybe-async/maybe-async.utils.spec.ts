import { describe, expect, it } from 'vitest';
import { andThen, isThenable } from './maybe-async.utils';

describe('isThenable', () => {
  it('tells the objects with a then method', () => {
    expect(isThenable(Promise.resolve(1))).toBe(true);
    expect(isThenable({ then: () => undefined })).toBe(true);
    expect(isThenable({ then: 1 })).toBe(false);
    expect(isThenable(null)).toBe(false);
    expect(isThenable(undefined)).toBe(false);
    expect(isThenable(1)).toBe(false);
  });
});

describe('andThen', () => {
  it('goes on at once with a value', () => {
    expect(andThen(1, value => value + 1)).toBe(2);
  });

  it('goes on once a promise settles', async () => {
    const result = andThen(Promise.resolve(1), value => value + 1);
    expect(isThenable(result)).toBe(true);
    await expect(result).resolves.toBe(2);
  });

  it('goes on once a thenable that is not a promise settles', async () => {
    const thenable: PromiseLike<number> = { then: (resolve, _) => Promise.resolve(resolve?.(3)) as never };
    await expect(andThen(thenable, value => value * 2)).resolves.toBe(6);
  });
});
