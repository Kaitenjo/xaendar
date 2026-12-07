// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { isUndefinedCustomElement } from './undefined-element.util';

describe('isUndefinedCustomElement', () => {
  it('tells an autonomous or a customized built-in custom element not defined yet', () => {
    expect(isUndefinedCustomElement(document.createElement('x-undefined-card'))).toBe(true);
    const button = document.createElement('button');
    button.setAttribute('is', 'x-undefined-copy');
    expect(isUndefinedCustomElement(button)).toBe(true);
  });

  it('tells apart a native element and a custom element defined in its registry', () => {
    customElements.define('x-defined-card', class extends HTMLElement { });
    customElements.define('x-defined-copy', class extends HTMLButtonElement { }, { extends: 'button' });
    const button = document.createElement('button');
    button.setAttribute('is', 'x-defined-copy');

    expect(isUndefinedCustomElement(document.createElement('div'))).toBe(false);
    expect(isUndefinedCustomElement(document.createElement('x-defined-card'))).toBe(false);
    expect(isUndefinedCustomElement(button)).toBe(false);
  });
});
