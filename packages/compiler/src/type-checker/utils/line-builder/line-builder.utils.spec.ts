import { describe, expect, it } from 'vitest';
import { indentLines, line, mapped, mappedSegments, parenthesized, plain } from './line-builder.utils';

describe('line-builder utils', () => {
  const span = { start: 1, end: 4 };

  it('marks a fragment as mapped', () => {
    expect(mapped('abc', span)).toEqual({ text: 'abc', span });
  });

  it('builds a plain line', () => {
    expect(plain('x')).toEqual({ text: 'x' });
  });

  it('composes a line of static parts without mappings', () => {
    expect(line('a', 'b')).toEqual({ text: 'ab' });
  });

  it('computes mapping columns from the accumulated text', () => {
    expect(line('if (', mapped('cond', span), ') {', mapped('x', span))).toEqual({
      text: 'if (cond) {x',
      mappings: [
        { columnStart: 4, columnEnd: 8, original: span },
        { columnStart: 11, columnEnd: 12, original: span }
      ]
    });
  });

  it('adds the finer mappings of a fragment after its whole mapping, moved to its column', () => {
    const identifier = { start: 10, end: 13 };
    const fragment = mappedSegments('root.foo;', span, [{ columnStart: 5, columnEnd: 8, original: identifier }]);

    expect(line('x = ', fragment)).toEqual({
      text: 'x = root.foo;',
      mappings: [
        { columnStart: 4, columnEnd: 13, original: span },
        { columnStart: 9, columnEnd: 12, original: identifier }
      ]
    });
  });

  it('writes a fragment between parentheses, mapped with them', () => {
    const identifier = { start: 10, end: 13 };

    expect(parenthesized(mapped('abc', span))).toEqual({ text: '(abc)', span });
    expect(parenthesized(mappedSegments('root.foo', span, [{ columnStart: 5, columnEnd: 8, original: identifier }]))).toEqual({
      text: '(root.foo)',
      span,
      segments: [{ columnStart: 6, columnEnd: 9, original: identifier }]
    });
  });

  it('indents lines and shifts their mappings', () => {
    const lines = indentLines([plain('a'), line(mapped('b', span))]);

    expect(lines[0]).toEqual({ text: '  a', mappings: undefined });
    expect(lines[1]).toEqual({
      text: '  b',
      mappings: [{ columnStart: 2, columnEnd: 3, original: span }]
    });
  });
});
