import { describe, expect, it } from 'vitest';
import { escapeMessageText, getExpressionKey, getPlaceholderBase, tidyMessageText } from './message-text.utils';

describe('escapeMessageText', () => {
  it('writes a backslash before \\, {, } and <', () => {
    expect(escapeMessageText('a\\b {c} <d> e')).toBe('a\\\\b \\{c\\} \\<d> e');
  });

  it('leaves any other text', () => {
    expect(escapeMessageText('Hello, world! 100% > 5 & più')).toBe('Hello, world! 100% > 5 & più');
  });
});

describe('tidyMessageText', () => {
  it('collapses the runs of ASCII whitespace and trims the ends', () => {
    expect(tidyMessageText('\n  a  \t b\r\n\f c  ')).toBe('a b c');
  });

  it('keeps the whitespace that is not ASCII', () => {
    expect(tidyMessageText('\u00a0 a\u00a0\u00a0b \u3000')).toBe('\u00a0 a\u00a0\u00a0b \u3000');
  });
});

describe('getPlaceholderBase', () => {
  it.each([
    ['name', 'name'],
    ['user.name', 'user_name'],
    ['a.b.c', 'a_b_c'],
    ['  user . name  ', 'user_name'],
    ['user.getName()', 'user_getName'],
    ['user.name ( )', 'user_name'],
    ['città.nome', 'città_nome'],
    ['$store.$value', '$store_$value'],
    ['name()', 'name'],
    ['a?.b', 'INTERPOLATION'],
    ['a.b(1)', 'INTERPOLATION'],
    ['a[0]', 'INTERPOLATION'],
    ['a + b', 'INTERPOLATION'],
    ['a.b().c', 'INTERPOLATION'],
    ['count() + 1', 'INTERPOLATION'],
    ['typeof a', 'INTERPOLATION'],
    ['\'a\'', 'INTERPOLATION'],
    ['1', 'INTERPOLATION'],
    ['a.1', 'INTERPOLATION']
  ])('names %j %j', (source, name) => {
    expect(getPlaceholderBase(source)).toBe(name);
  });
});

describe('getExpressionKey', () => {
  it('ignores the whitespace that separates nothing', () => {
    expect(getExpressionKey('user . name')).toBe(getExpressionKey('user.name'));
    expect(getExpressionKey('a +\n  b')).toBe(getExpressionKey('a+b'));
  });

  it('keeps the whitespace between two names', () => {
    expect(getExpressionKey('typeof   a')).toBe('typeof a');
    expect(getExpressionKey('typeof a')).not.toBe(getExpressionKey('typeofa'));
    expect(getExpressionKey('a in  b')).toBe('a in b');
  });

  it('keeps an expression writing a string as it is', () => {
    expect(getExpressionKey('f( \'a b\')')).toBe('f( \'a b\')');
    expect(getExpressionKey('\'a b\'')).not.toBe(getExpressionKey('\'ab\''));
    expect(getExpressionKey('"x"')).toBe('"x"');
    expect(getExpressionKey('`x ${y}`')).toBe('`x ${y}`');
  });
});
