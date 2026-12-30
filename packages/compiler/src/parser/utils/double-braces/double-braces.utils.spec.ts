import { describe, expect, it } from 'vitest';
import { describeDoubleBraces, readDoubleBraces } from './double-braces.utils';

describe('readDoubleBraces', () => {
  it('reads the expression between the inner braces', () => {
    expect(readDoubleBraces(' { user.name } ')).toBe('user.name');
    expect(readDoubleBraces('{count()}')).toBe('count()');
    expect(readDoubleBraces('{{ name }}')).toBe('name');
    expect(readDoubleBraces('{{ count() }}')).toBe('count()');
    expect(readDoubleBraces('{ { a: 1 } }')).toBe('{ a: 1 }');
  });

  it('reads nothing without them, or when they hold no expression', () => {
    expect(readDoubleBraces('a }')).toBeUndefined();
    expect(readDoubleBraces('{ a')).toBeUndefined();
    expect(readDoubleBraces('{')).toBeUndefined();
    expect(readDoubleBraces('{ a: 1 }')).toBeUndefined();
    expect(readDoubleBraces('{}')).toBeUndefined();
  });
});

describe('describeDoubleBraces', () => {
  it('writes the expression with one brace on each side, or the one given', () => {
    expect(describeDoubleBraces('count()')).toBe('An interpolation has one brace on each side: write { count() }, not {{ count() }}.');
    expect(describeDoubleBraces('name', 'name()')).toBe('An interpolation has one brace on each side: write { name() }, not {{ name }}.');
  });
});
