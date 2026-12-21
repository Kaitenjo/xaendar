import { describe, expect, it } from 'vitest';
import { isNotFound, notFound, NotFoundError } from './not-found.utils';

describe('notFound', () => {
  it('makes the error telling that what a route shows does not exist', () => {
    const error = notFound('No user 42');
    expect(error).toBeInstanceOf(NotFoundError);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('NotFoundError');
    expect(error.message).toBe('No user 42');
    expect(notFound().message).toBe('Not found');
  });

  it('tells the error of notFound from the others', () => {
    expect(isNotFound(notFound())).toBe(true);
    expect(isNotFound(new Error('Not found'))).toBe(false);
    expect(isNotFound(undefined)).toBe(false);
  });
});
