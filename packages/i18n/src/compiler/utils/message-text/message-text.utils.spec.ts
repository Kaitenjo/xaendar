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
    ['a[0]', 'INTERPOLATION'],
    ['a + b', 'INTERPOLATION'],
    ['count() + 1', 'INTERPOLATION'],
    ['typeof a', 'INTERPOLATION'],
    ['\'a\'', 'INTERPOLATION'],
    ['1', 'INTERPOLATION'],
    ['a.1', 'INTERPOLATION'],
    ['a.b().c', 'a_b_c'],
    ['files().length', 'files_length'],
    ['this.name', 'name'],
    ['this.order!.date', 'order_date'],
    ['a?.b', 'a_b'],
    ['a!?.b()?.c!', 'a_b_c'],
    ['a?.()', 'INTERPOLATION'],
    ['a?.[0]', 'INTERPOLATION'],
    ['a ?? b', 'a'],
    ['user()?.name ?? "guest"', 'user_name'],
    ['a + b ?? c', 'INTERPOLATION'],
    ['a ? b : c', 'INTERPOLATION'],
    ['a ? b ?? c : d', 'INTERPOLATION'],
    ['formatCurrency( paid, "EUR" )', 'paid'],
    ['formatCurrency(order()?.total, "EUR")', 'order_total'],
    ['formatDate(post.date ?? now(), { dateStyle: "long" })', 'post_date'],
    ['formatDate(d) ?? "—"', 'd'],
    ['formatDate(round(d), 1)', 'd'],
    ['items.join(", ")', 'items_join'],
    ['price.toFixed(2)', 'price_toFixed'],
    ['formatPercent(done() / total())', 'formatPercent'],
    ['label("a ?? b) (")', 'label'],
    ['label(")", a)', 'label'],
    ['f(a) + g(b)', 'INTERPOLATION'],
    ['f(a).b', 'INTERPOLATION'],
    ['formatDate(d as Date)', 'd'],
    ['a as unknown as Map<string>[]', 'a'],
    ['formatDate(now() as Date)', 'now'],
    ['formatDate(d! as Date)', 'd'],
    ['(a)', 'a'],
    ['(a ?? b)', 'a'],
    ['(order() as Order)?.total', 'order_total'],
    ['(a + b).c', 'INTERPOLATION'],
    ['(a)(b)', 'INTERPOLATION'],
    ['this.#user()?.#name', 'user_name'],
    ['f(this.#a)', 'a'],
    ['null', 'INTERPOLATION'],
    ['label(true)', 'label'],
    ['nullable', 'nullable'],
    ['(a) => a', 'INTERPOLATION'],
    ['new Date(a)', 'INTERPOLATION']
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
