// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { inlineStyleOf } from './inline-style.util';

describe('inlineStyleOf', () => {
  it('gives the inline style of an element, the one of a form with a field named style included', () => {
    const paragraph = document.createElement('p');
    const form = document.createElement('form');
    form.setAttribute('style', 'gap: 4px;');
    // As a browser gives it: happy-dom keeps the style of the form
    Object.defineProperty(form, 'style', { configurable: true, value: document.createElement('select') });

    expect(inlineStyleOf(paragraph)).toBe(paragraph.style);
    expect(inlineStyleOf(form).getPropertyValue('gap')).toBe('4px');
  });
});
