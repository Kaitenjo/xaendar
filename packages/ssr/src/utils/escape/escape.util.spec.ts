import { describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadServerDom } = await import('@xaendar/ssr/dom');
  loadServerDom();
});

const { _escapeAttribute, _escapeRawText, _escapeText, _ssrAttribute, writeNonceAttribute } = await import('./escape.util');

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
