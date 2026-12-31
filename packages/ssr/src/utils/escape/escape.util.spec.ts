import { describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadServerDom } = await import('@xaendar/ssr/dom');
  loadServerDom();
});

const { _escapeAttribute, _escapeRawText, _escapeText, _ssrAttribute, _ssrTokens, writeNonceAttribute } = await import('./escape.util');
const { _createStylingState, _setExpressionStyling } = await import('@xaendar/core');
const { ServerElement } = await import('../../dom/server-element/server-element');

describe('escape helpers', () => {
  it('converts the value of an interpolation as the browser renders it, and escapes it', () => {
    expect(_escapeText('<b> & </b>')).toBe('&lt;b&gt; &amp; &lt;/b&gt;');
    expect(_escapeText(null)).toBe('');
    expect(_escapeText(undefined)).toBe('');
    expect(_escapeText(0)).toBe('0');
    expect(_escapeText(Symbol('x'))).toBe('Symbol(x)');
    expect(_escapeRawText(Symbol('x'), 'style')).toBe('Symbol(x)');
  });

  it('converts the value of an attribute as the client writes it, and escapes it', () => {
    expect(_escapeAttribute('"a" & <b>')).toBe('&quot;a&quot; &amp; &lt;b&gt;');
    expect(_escapeAttribute(Symbol('x'))).toBe('Symbol(x)');
  });

  it('writes a bound attribute with its value escaped, and leaves it out for null and undefined, as the client removes it', () => {
    expect(_ssrAttribute('title', '"a" & <b>')).toBe(' title="&quot;a&quot; &amp; &lt;b&gt;"');
    expect(_ssrAttribute('tabindex', 0)).toBe(' tabindex="0"');
    expect(_ssrAttribute('title', null)).toBe('');
    expect(_ssrAttribute('title', undefined)).toBe('');
  });

  it('writes a boolean as the client does: empty or left out on an attribute, its text on an aria-* or enumerated one', () => {
    expect(_ssrAttribute('disabled', true)).toBe(' disabled=""');
    expect(_ssrAttribute('disabled', false)).toBe('');
    expect(_ssrAttribute('aria-expanded', true)).toBe(' aria-expanded="true"');
    expect(_ssrAttribute('aria-expanded', false)).toBe(' aria-expanded="false"');
    expect(_ssrAttribute('draggable', false)).toBe(' draggable="false"');
  });

  it('writes the tokens of a string, then the ones toggled, escaped, and nothing without any', () => {
    expect(_ssrTokens('class', ' b a\tb ')).toBe(' class="b a"');
    expect(_ssrTokens('part', false)).toBe(' part="false"');
    expect(_ssrTokens('class', 'a"b<c')).toBe(' class="a&quot;b&lt;c"');
    expect(_ssrTokens('class', null, ['a', 'b', 'c'], [1, 0, true])).toBe(' class="a c"');
    expect(_ssrTokens('class', 'a b', ['a'], [''])).toBe(' class="b"');
    expect([_ssrTokens('class', undefined), _ssrTokens('class', ' '), _ssrTokens('class', 'a', ['a'], [false])]).toEqual(['', '', '']);
  });

  it('writes the class the styling setter of the client writes, whatever the values', () => {
    const values = [undefined, null, false, true, 0, 1, Number.NaN, '', ' ', 'a', 'b  a b', ['a', 'c'], {}, 'x"<y>'];
    for (const string of values) {
      for (const first of values) {
        for (const second of values) {
          const element = new ServerElement() as unknown as Element;
          _createStylingState(element, 'class');
          _setExpressionStyling([] as unknown as Parameters<typeof _setExpressionStyling>[0], element, { name: 'class', string: () => string, keys: ['a', 'd'], values: [() => first, () => second], setter: _setExpressionStyling });
          const text = element.getAttribute('class');
          expect(_ssrTokens('class', string, ['a', 'd'], [first, second])).toBe(text === null ? '' : ` class="${_escapeAttribute(text)}"`);
        }
      }
    }
  });

  it('writes the value of an interpolation in a raw text element as it is, except for its end tag', () => {
    expect(_escapeRawText('a < b </style>', 'style')).toBe('a < b <\\/style>');
    expect(_escapeRawText('/style><img>', 'style')).toBe('\\/style><img>');
    expect(_escapeRawText('a</st', 'style')).toBe('a<\\/st');
    expect(_escapeRawText(1, 'script')).toBe('1');
    expect(_escapeRawText(undefined, 'script')).toBe('');
  });

  it('writes the nonce of the response escaped, and nothing without one', () => {
    expect(writeNonceAttribute('a"b')).toBe(' nonce="a&quot;b"');
    expect(writeNonceAttribute('')).toBe('');
    expect(writeNonceAttribute(undefined)).toBe('');
  });
});
