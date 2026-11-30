import { describe, expect, it } from 'vitest';
import { getElementSelector, isCustomElementSelector, splitScopedSelector } from './element-selector.utils';

describe('getElementSelector', () => {
  it('returns the is attribute of a customized built-in element', () => {
    expect(getElementSelector({ tagName: 'button', is: 'copy-button' })).toBe('copy-button');
  });

  it('returns the tag name qualified by the scope of an element of a scope', () => {
    expect(getElementSelector({ tagName: 'acme-button', scope: 'legacy' })).toBe('legacy:acme-button');
  });

  it('returns the tag name of any other element', () => {
    expect(getElementSelector({ tagName: 'my-card' })).toBe('my-card');
    expect(getElementSelector({ tagName: 'div' })).toBe('div');
  });
});

describe('splitScopedSelector', () => {
  it('splits the scope from the name', () => {
    expect(splitScopedSelector('legacy:tooltip')).toEqual(['legacy', 'tooltip']);
    expect(splitScopedSelector('tooltip')).toEqual([undefined, 'tooltip']);
  });
});

describe('isCustomElementSelector', () => {
  it('tells a custom element name, qualified by a scope or not', () => {
    expect(isCustomElementSelector('legacy:acme-button')).toBe(true);
    expect(isCustomElementSelector('acme-button')).toBe(true);
    expect(isCustomElementSelector('div')).toBe(false);
    expect(isCustomElementSelector('My-el')).toBe(false);
    expect(isCustomElementSelector('-el')).toBe(false);
    expect(isCustomElementSelector('annotation-xml')).toBe(false);
  });
});
