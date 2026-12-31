import { describe, expect, it } from 'vitest';
import { ServerElement } from '../server-element/server-element';

describe('ServerTokenList', () => {
  it('reads the distinct tokens of the attribute, separated by any ASCII whitespace', () => {
    const element = new ServerElement();
    element.setAttribute('class', ' a\tb\na  c ');

    expect(element.classList.length).toBe(3);
    expect(element.classList.contains('c')).toBe(true);
    expect(element.classList.contains('d')).toBe(false);
    expect(element.classList.value).toBe(' a\tb\na  c ');
    expect(element.classList.toString()).toBe(' a\tb\na  c ');
  });

  it('reads no token, and an empty value, when the element does not have the attribute', () => {
    const element = new ServerElement();

    expect(element.classList.length).toBe(0);
    expect(element.classList.value).toBe('');
  });

  it('adds the tokens it does not hold at the end, writing the attribute as an ordered set', () => {
    const element = new ServerElement();
    element.setAttribute('class', 'a  b a');

    element.classList.add('c', 'a', 'd');

    expect(element.getAttribute('class')).toBe('a b c d');
  });

  it('adds no attribute for no token, and writes the one the element has as an ordered set', () => {
    const element = new ServerElement();
    element.classList.add();
    expect(element.hasAttribute('class')).toBe(false);

    element.setAttribute('class', 'a  b a');
    element.classList.add();
    expect(element.getAttribute('class')).toBe('a b');
  });

  it('removes tokens, writing the attribute even when nothing changes, unless the element does not have it', () => {
    const element = new ServerElement();
    element.classList.remove('a');
    expect(element.hasAttribute('class')).toBe(false);

    element.setAttribute('class', 'a  b');
    element.classList.remove('c');
    expect(element.getAttribute('class')).toBe('a b');

    element.classList.remove('a', 'b');
    expect(element.getAttribute('class')).toBe('');
  });

  it('toggles a token, force only adding or only removing it, without writing the attribute when nothing changes', () => {
    const element = new ServerElement();

    expect(element.classList.toggle('a', false)).toBe(false);
    expect(element.hasAttribute('class')).toBe(false);
    expect(element.classList.toggle('a')).toBe(true);
    expect(element.classList.toggle('b', true)).toBe(true);
    expect(element.getAttribute('class')).toBe('a b');
    expect(element.classList.toggle('a', true)).toBe(true);
    expect(element.classList.toggle('a')).toBe(false);
    expect(element.getAttribute('class')).toBe('b');
  });

  it('throws for an empty token or one holding whitespace, as DOMTokenList does', () => {
    const element = new ServerElement();

    expect(() => element.classList.add('')).toThrow(expect.objectContaining({ name: 'SyntaxError' }));
    expect(() => element.classList.toggle('a b')).toThrow(expect.objectContaining({ name: 'InvalidCharacterError' }));
  });

  it('replaces a token at its place, once, telling whether the attribute held it', () => {
    const element = new ServerElement();
    element.className = 'a b c';

    expect(element.classList.replace('b', 'x')).toBe(true);
    expect(element.className).toBe('a x c');
    expect(element.classList.replace('x', 'a')).toBe(true);
    expect(element.className).toBe('a c');
    expect(element.classList.replace('b', 'x')).toBe(false);
    expect(() => element.classList.replace('a', '')).toThrow('The token must not be empty');
  });

  it('writes its value, and gives its tokens in order', () => {
    const element = new ServerElement();
    element.classList.value = 'a  b';
    const seen = new Array<string>();
    element.classList.forEach((token, index) => seen.push(`${index}${token}`));

    expect(element.className).toBe('a  b');
    expect(seen).toEqual(['0a', '1b']);
    expect([...element.classList]).toEqual(['a', 'b']);
    expect([[...element.classList.values()], [...element.classList.keys()], [...element.classList.entries()]]).toEqual([['a', 'b'], [0, 1], [[0, 'a'], [1, 'b']]]);
    expect([element.classList.item(1), element.classList.item(2)]).toEqual(['b', null]);
  });
});
