import { describe, expect, it } from 'vitest';
import { createRegistry } from '../extension/utils/create-registry/create-registry.utils';
import { BUILTIN_KEYWORDS } from './builtin-keywords.constant';

describe('BUILTIN_KEYWORDS', () => {
  it('lists each keyword once', () => {
    expect(new Set(BUILTIN_KEYWORDS).size).toBe(BUILTIN_KEYWORDS.length);
  });

  it.each(BUILTIN_KEYWORDS)('keeps the keyword @%s from the extensions', keyword => {
    const extension = { name: 'a', apiVersion: 1, lexer: { blocks: [{ keyword }] }, parser: { [keyword]: () => ({}) as never }, typeCheck: { [keyword]: () => [] }, clientGenerator: { [keyword]: async () => undefined } };

    expect(() => createRegistry([extension])).toThrow(`declares the keyword @${keyword}, which the compiler uses already`);
  });
});
