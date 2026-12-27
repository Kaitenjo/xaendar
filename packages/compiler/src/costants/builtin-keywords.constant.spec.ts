import { describe, expect, it } from 'vitest';
import { createRegistry } from '../extension/utils/create-registry/create-registry.utils';
import { BUILTIN_KEYWORDS } from './builtin-keywords.constant';

describe('BUILTIN_KEYWORDS', () => {
  it('tells what each keyword starts', () => {
    const keywordsOf = (role: string) => [...BUILTIN_KEYWORDS].filter(([, keywordRole]) => keywordRole === role).map(([keyword]) => keyword);

    expect(keywordsOf('block')).toEqual(['for', 'if', 'switch', 'hydrate', 'client', 'render', 'try', 'defer', 'await']);
    expect(keywordsOf('branch')).toEqual(['empty', 'else', 'case', 'default', 'placeholder', 'catch', 'loading', 'error']);
    expect(keywordsOf('statement')).toEqual(['let', 'import']);
  });

  it.each([...BUILTIN_KEYWORDS.keys()])('keeps the keyword @%s from the extensions', keyword => {
    const extension = { name: 'a', apiVersion: 1, lexer: { blocks: [{ keyword }] }, parser: { [keyword]: () => ({}) as never }, typeCheck: { [keyword]: () => [] }, clientGenerator: { [keyword]: async () => undefined } };

    expect(() => createRegistry([extension])).toThrow(`declares the keyword @${keyword}, which the compiler uses already`);
  });
});
