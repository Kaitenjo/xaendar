import { describe, expect, it } from 'vitest';
import { parseTypeArguments } from './type-arguments.utils';

describe('parseTypeArguments', () => {
  it('splits the types at the commas, with their span in the template', () => {
    expect(parseTypeArguments('string, number', 10)).toEqual([
      { text: 'string', span: { start: 10, end: 16 } },
      { text: 'number', span: { start: 18, end: 24 } }
    ]);
  });

  it.each([
    ['generic types', 'Map<string, number>, Set<T>', ['Map<string, number>', 'Set<T>']],
    ['tuples and object types', '[string, number], { a: string, b: number }', ['[string, number]', '{ a: string, b: number }']],
    ['function types, their arrow included', '(a: string, b: number) => void, string', ['(a: string, b: number) => void', 'string']],
    ['literal types holding commas and brackets', '\'a, b\', "<", `c, ${string}`', ['\'a, b\'', '"<"', '`c, ${string}`']],
    ['literal types holding escaped quotes', String.raw`'a\', b', "c\", d"`, [String.raw`'a\', b'`, String.raw`"c\", d"`]],
    ['spaces and line breaks around the types', '\n  A ,\n  B\n', ['A', 'B']],
    ['a trailing comma', 'A, B,', ['A', 'B']]
  ])('keeps the commas inside a group out of the split: %s', (_description, text, expected) => {
    expect(parseTypeArguments(text, 0).map(({ text: type }) => type)).toEqual(expected);
  });

  it('throws for an empty type argument', () => {
    expect(() => parseTypeArguments('A,, B', 0)).toThrow('A type argument cannot be empty');
  });

  describe('nesting', () => {
    const TOO_DEEP = 'The expression nests more than 256 operations, calls, accesses or groups into one another: split it with @let, or move it into a member of the component';
    const nest = (count: number): string => `${'A<'.repeat(count)}B${'>'.repeat(count)}`;

    it('rejects a type nesting more nodes than an expression may, which the type-check reads recursively, on the node nested too deep', () => {
      expect(() => parseTypeArguments(`string, ${nest(254)}`, 10)).not.toThrow();

      // The name of the 256th reference is nested too deep
      const start = 10 + 'string, '.length + 255 * 'A<'.length;
      expect(() => parseTypeArguments(`string, ${nest(300)}`, 10)).toThrow(expect.objectContaining({ message: TOO_DEEP, cause: { start, end: start + 1 } }));
    });

    it('rejects what follows a ; in a type argument nesting too deep too, and a type exhausting the stack of the parser of TypeScript on the whole type', () => {
      expect(() => parseTypeArguments(`string; ${'('.repeat(300)}a${')'.repeat(300)}`, 0)).toThrow(TOO_DEEP);

      const type = nest(100000);
      expect(() => parseTypeArguments(type, 10)).toThrow(expect.objectContaining({ message: TOO_DEEP, cause: { start: 10, end: 10 + type.length } }));
    });
  });
});
