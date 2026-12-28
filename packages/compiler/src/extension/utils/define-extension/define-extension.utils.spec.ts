import { describe, expect, it } from 'vitest';
import { defineExtension } from './define-extension.utils';

describe('defineExtension', () => {
  it('returns the extension frozen', () => {
    const extension = defineExtension({ name: 'a', apiVersion: 1 });

    expect(extension).toEqual({ name: 'a', apiVersion: 1 });
    expect(Object.isFrozen(extension)).toBe(true);
  });

  it('rejects an extension written for another version of the API, naming it and both versions', () => {
    expect(() => defineExtension({ name: 'a', apiVersion: 2 })).toThrow('Extension "a" is written for the API 2 of the compiler, which provides the API 1: update the extension, or the compiler');
  });
});
