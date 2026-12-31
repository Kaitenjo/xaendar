import { describe, expect, it, vi } from 'vitest';
import type { AttributeOwner } from '../types/attribute-owner.type';
import { ServerTokenList } from '../server-token-list/server-token-list';
import { ServerStyleDeclaration } from './server-style-declaration';

/**
 * An element holding its attributes in a map.
 */
function ownerWith(style?: string): AttributeOwner & { attributes: Map<string, string> } {
  const attributes = new Map<string, string>();
  if (style !== undefined) {
    attributes.set('style', style);
  }

  return {
    attributes,
    getAttribute: name => attributes.get(name) ?? null,
    setAttribute: (name, value) => attributes.set(name, value)
  };
}

describe('ServerStyleDeclaration', () => {
  it('reads the declarations of the style attribute', () => {
    const style = new ServerStyleDeclaration(ownerWith('color: red;width:10px; ;--x: a:b'));

    expect(style.length).toBe(3);
    expect(style.getPropertyValue('color')).toBe('red');
    expect(style.getPropertyValue('width')).toBe('10px');
    expect(style.getPropertyValue('--x')).toBe('a:b');
    expect(style.getPropertyValue('height')).toBe('');
  });

  it('reads and writes the properties by their camelCase names, as a browser, the vendor prefixes and float included', () => {
    const owner = ownerWith('background-color: red;');
    const style = new ServerStyleDeclaration(owner) as ServerStyleDeclaration & Record<string, unknown>;

    expect(style.backgroundColor).toBe('red');
    style.MozAppearance = 'none';
    style.msTransform = 'none';
    style.cssFloat = 'left';
    style.backgroundColor = null;
    const own = Symbol('own');
    (style as unknown as Record<symbol, number>)[own] = 1;

    expect(style.cssText).toBe('-moz-appearance: none; -ms-transform: none; float: left;');
    expect((style as unknown as Record<symbol, number>)[own]).toBe(1);
    expect(style.length).toBe(3);
  });

  it('keeps the members of every object, and gives no property of CSS to the other models of an attribute', () => {
    const style = new ServerStyleDeclaration(ownerWith('color: red;'));
    const tokens = new ServerTokenList(ownerWith(), 'class') as ServerTokenList & Record<string, unknown>;
    tokens.color = 'blue';

    expect(style.valueOf()).toBe(style);
    expect(String(style)).toBe('[object Object]');
    expect(tokens.color).toBe('blue');
    expect(tokens.display).toBeUndefined();
    expect(tokens.length).toBe(0);
  });

  it('runs no proxy for its own members, reached for a name nothing declares alone', () => {
    const get = vi.spyOn(Reflect, 'get');
    const set = vi.spyOn(Reflect, 'set');
    const style = new ServerStyleDeclaration(ownerWith('color: red;'));
    style.setProperty('width', '1px');
    style.removeProperty('color');
    const text = style.cssText;
    const calls = get.mock.calls.length + set.mock.calls.length;
    vi.restoreAllMocks();

    expect(text).toBe('width: 1px;');
    expect(calls).toBe(0);
  });

  it('declares a property in its place, or at the end, writing the attribute as a browser serializes it', () => {
    const owner = ownerWith('color: red; width: 10px;');
    const style = new ServerStyleDeclaration(owner);

    style.setProperty('color', 'blue');
    style.setProperty('--accent', '#fff');

    expect(style.cssText).toBe('color: blue; width: 10px; --accent: #fff;');
  });

  it('reads and writes the text of the declarations as the style attribute, as it is', () => {
    const owner = ownerWith();
    const style = new ServerStyleDeclaration(owner);

    expect(style.cssText).toBe('');
    style.cssText = 'color: red; width: 1px';

    expect(style.cssText).toBe('color: red; width: 1px');
    expect(style.cssText).toBe('color: red; width: 1px');
  });

  it('writes the attribute of an element without one', () => {
    const owner = ownerWith();
    const style = new ServerStyleDeclaration(owner);
    style.setProperty('width', '50%');
    expect(owner.attributes.get('style')).toBe('');
    expect(style.cssText).toBe('width: 50%;');
  });

  it('removes a property, returning its value, and removes the one an empty value sets', () => {
    const owner = ownerWith('color: red; width: 10px;');
    const style = new ServerStyleDeclaration(owner);

    expect(style.removeProperty('color')).toBe('red');
    expect(style.removeProperty('height')).toBe('');
    style.setProperty('width', '');

    expect(style.cssText).toBe('');
    expect(style.length).toBe(0);
  });

  it('reads and writes the priority of a property, as a browser serializes it', () => {
    const owner = ownerWith('color: red !important; top: 0;');
    const style = new ServerStyleDeclaration(owner);
    expect(style.getPropertyValue('color')).toBe('red');
    expect(style.getPropertyPriority('color')).toBe('important');
    expect(style.getPropertyPriority('top')).toBe('');
    expect(style.getPropertyPriority('left')).toBe('');

    style.setProperty('top', '1px', 'important');
    expect(style.cssText).toBe('color: red !important; top: 1px !important;');
    expect(style.removeProperty('top')).toBe('1px');
  });

  it('ignores a value a ; would end, adding no declaration, as a browser rejects it', () => {
    const owner = ownerWith('color: blue;');
    const style = new ServerStyleDeclaration(owner);

    style.setProperty('color', 'red; position: fixed');
    style.setProperty('width', '1px;');
    style.setProperty('height', ' ');
    style.setProperty('--x', 'a(');
    style.setProperty('content', '"a');
    style.setProperty('background', 'url("a;b")');

    expect(style.cssText).toBe('color: blue; background: url("a;b");');
  });

  it('ignores a value leaving open a comment or ending with a backslash, and one holding its priority', () => {
    const style = new ServerStyleDeclaration(ownerWith('color: blue;'));

    style.setProperty('color', 'red /*');
    style.setProperty('width', '1px\\');
    style.setProperty('top', '1px !important');
    style.setProperty('--x', 'a) b');

    expect(style.cssText).toBe('color: blue;');
  });

  it('keeps a value as the browser reads it, without its comments, for a name in any case', () => {
    const style = new ServerStyleDeclaration(ownerWith(''));

    style.setProperty('color', 'red /* note */');
    style.setProperty('Width', '1px', 'important');

    expect(style.cssText).toBe('color: red; Width: 1px !important;');
  });

  it('reads each property once, as the browser applies it: the last one with !important, else the last one', () => {
    const style = new ServerStyleDeclaration(ownerWith('color: red !important; /* note */ color: blue; height: 100vh; height: 100dvh'));

    expect(style.getPropertyValue('color')).toBe('red');
    expect(style.getPropertyPriority('color')).toBe('important');
    expect(style.getPropertyValue('height')).toBe('100dvh');
    expect(style.length).toBe(2);
  });

  it('keeps a ; inside parentheses or quotes in its value', () => {
    const owner = ownerWith('background: url(a;b.png); content: "x;y";');
    const style = new ServerStyleDeclaration(owner);
    expect(style.getPropertyValue('background')).toBe('url(a;b.png)');
    expect(style.length).toBe(2);
  });
});
