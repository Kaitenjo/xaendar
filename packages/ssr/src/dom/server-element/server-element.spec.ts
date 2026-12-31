import { describe, expect, it } from 'vitest';
import { isLinear } from '../../../../internals/src/testing/time-growth.testing';
import { ServerDocument } from '../server-document/server-document';
import { ServerElement } from './server-element';

describe('ServerElement', () => {
  it('reads its tag name from the local name assigned after constructing it, uppercase as the tag name of an element of the HTML namespace', () => {
    const element = new ServerElement();
    element.localName = 'my-card';

    expect(element.localName).toBe('my-card');
    expect(element.tagName).toBe('MY-CARD');
  });

  it('is an element, connected once its parents, from a shadow root to its host, reach the document of a page', () => {
    const element = new ServerElement();
    const host = new ServerElement();
    const root = { nodeType: 11, parentNode: null, host } as never;

    expect(element.nodeType).toBe(1);
    expect(element.isConnected).toBe(false);
    element.parentNode = root;
    expect(element.isConnected).toBe(false);
    host.parentNode = new ServerDocument();
    expect(element.isConnected).toBe(true);
  });

  it('reflects into their attributes the properties a browser reflects, and the camelCase properties of its style', () => {
    const element = new ServerElement();
    element.id = 'menu';
    element.className = 'open wide';
    element.title = 'Menu';
    element.lang = 'it';
    element.dir = 'rtl';
    element.slot = 'end';
    element.hidden = true;
    const style = element.style as unknown as Record<string, string>;
    style.display = 'none';
    style.webkitUserSelect = 'none';

    expect(element.getAttributeNames()).toEqual(['id', 'class', 'title', 'lang', 'dir', 'slot', 'hidden', 'style']);
    expect([element.id, element.className, element.title, element.lang, element.dir, element.slot, element.hidden]).toEqual(['menu', 'open wide', 'Menu', 'it', 'rtl', 'end', true]);
    expect(element.getAttribute('style')).toBe('display: none; -webkit-user-select: none;');
    expect(style.display).toBe('none');

    element.hidden = 'until-found';
    expect([element.hidden, element.getAttribute('hidden')]).toEqual(['until-found', 'until-found']);
    element.hidden = false;
    style.display = '';
    expect(element.hasAttribute('hidden')).toBe(false);
    expect(element.getAttribute('style')).toBe('-webkit-user-select: none;');
    expect(new ServerElement().id).toBe('');
    expect(new ServerElement().className + new ServerElement().title + new ServerElement().lang + new ServerElement().dir + new ServerElement().slot).toBe('');
  });

  it('writes the attributes as strings, a new one after the others, an existing one in its place', () => {
    const element = new ServerElement();
    element.setAttribute('title', 'a');
    element.setAttribute('id', 1 as unknown as string);
    element.setAttribute('title', 'b');

    expect(element.getAttributeNames()).toEqual(['title', 'id']);
    expect(element.getAttribute('title')).toBe('b');
    expect(element.getAttribute('id')).toBe('1');
    expect(element.getAttribute('lang')).toBeNull();
  });

  it.each(['', 'x onmouseover', 'x\tonmouseover', 'x\nonmouseover', 'x\fy', 'x\ry', 'x/y', 'x=y', 'x>y', 'x\0y'])('throws an InvalidCharacterError for the name %j, as Element.setAttribute does, instead of writing it into the start tag', name => {
    const element = new ServerElement();

    expect(() => element.setAttribute(name, 'v')).toThrow(expect.objectContaining({ name: 'InvalidCharacterError' }));
    expect(() => element.toggleAttribute(name)).toThrow(expect.objectContaining({ name: 'InvalidCharacterError' }));
    expect(element.getAttributeNames()).toEqual([]);
  });

  it('writes an attribute whose name holds characters the HTML parser keeps in a name', () => {
    const element = new ServerElement();
    element.setAttribute('x"y', 'v');
    element.setAttribute('x<y', 'w');
    element.setAttribute('@click.x:y', '');

    expect(element.getAttributeNames()).toEqual(['x"y', 'x<y', '@click.x:y']);
  });

  it('removes an attribute', () => {
    const element = new ServerElement();
    element.setAttribute('title', 'a');

    element.removeAttribute('title');

    expect(element.hasAttribute('title')).toBe(false);
  });

  it('toggles an attribute as Element.toggleAttribute does', () => {
    const element = new ServerElement();

    expect(element.toggleAttribute('disabled', false)).toBe(false);
    expect(element.hasAttribute('disabled')).toBe(false);
    expect(element.toggleAttribute('disabled')).toBe(true);
    expect(element.getAttribute('disabled')).toBe('');
    expect(element.toggleAttribute('disabled', true)).toBe(true);
    expect(element.toggleAttribute('disabled')).toBe(false);
    expect(element.hasAttribute('disabled')).toBe(false);
  });

  it('writes the changes of its style and of its classes when the attribute is read, the attribute keeping the place of the first change', () => {
    const element = new ServerElement();
    element.setAttribute('id', 'a');
    element.style.setProperty('color', 'red');
    element.classList.add('b');
    element.setAttribute('title', 't');
    element.style.setProperty('width', '1px');
    element.classList.add('c');

    expect(element.getAttributeNames()).toEqual(['id', 'style', 'class', 'title']);
    expect(element.getAttribute('style')).toBe('color: red; width: 1px;');
    expect(element.getAttribute('class')).toBe('b c');
    element.style.setProperty('color', 'blue');
    expect(element.style.cssText).toBe('color: blue; width: 1px;');
  });

  it('drops the changes of its style and of its classes not written yet when the attribute is written or removed', () => {
    const element = new ServerElement();
    element.style.setProperty('color', 'red');
    element.setAttribute('style', 'top: 0');
    element.classList.add('a');
    element.removeAttribute('class');

    expect(element.getAttribute('style')).toBe('top: 0');
    expect(element.style.getPropertyValue('top')).toBe('0');
    expect(element.hasAttribute('class')).toBe(false);
    expect(element.classList.contains('a')).toBe(false);
  });

  it('sets the properties of a style of many declarations in a time linear in their number', () => {
    const create = (length: number): ServerElement => {
      const element = new ServerElement();
      element.setAttribute('style', Array.from({ length }, (_, i) => `--v${i}: ${i}px`).join('; '));
      for (let i = 0; i < length; i++) {
        const { style } = element;
        if (style.getPropertyValue(`--v${i}`) !== `${i + 1}px` || style.getPropertyPriority(`--v${i}`)) {
          style.setProperty(`--v${i}`, `${i + 1}px`);
        }
      }

      return element;
    };
    const element = create(4_000);

    expect(isLinear(create, 500)).toBe(true);
    expect(element.getAttribute('style')!.startsWith('--v0: 1px; --v1: 2px;')).toBe(true);
  });

  it('writes its parts, and a text assigned to its parts, its classes or its style', () => {
    const element = new ServerElement();
    element.part.add('label');
    element.part.add('icon');
    expect(element.getAttribute('part')).toBe('label icon');
    // The setters take a text, as the ones of a browser
    Object.assign(element, { part: 'thumb', classList: 'a b', style: 'color: red' });

    expect(element.part.contains('thumb')).toBe(true);
    expect(element.classList.contains('b')).toBe(true);
    expect(element.style.getPropertyValue('color')).toBe('red');
    expect(element.getAttributeNames()).toEqual(['part', 'class', 'style']);
  });

  it('writes a text as its content, escaped as its tag asks', () => {
    const element = new ServerElement();
    element.localName = 'p';
    expect(element.textContent).toBe('');
    element.textContent = 'a < b';
    expect([element.textContent, element.innerHTML]).toEqual(['a < b', 'a &lt; b']);
    element.textContent = null;
    expect([element.textContent, element.innerHTML]).toEqual(['', '']);

    const style = new ServerElement();
    style.localName = 'style';
    style.textContent = 'a > b { color: red } </style>';
    expect(style.innerHTML).toBe('a > b { color: red } <\\/style>');
  });

  it('writes the text assigned to innerText, a <br> for each line feed unless its content is not markup', () => {
    const element = new ServerElement();
    element.localName = 'p';
    element.innerText = 'a < b\r\nc\nd\re';
    expect([element.innerText, element.innerHTML]).toEqual(['a < b\r\nc\nd\re', 'a &lt; b<br>c<br>d<br>e']);
    element.innerText = null;
    expect([element.innerText, element.innerHTML]).toEqual(['', '']);

    const style = new ServerElement();
    style.localName = 'style';
    style.innerText = 'a{}\nb{}';
    expect(style.innerHTML).toBe('a{}\nb{}');
  });

  it('tells whether it has attributes, and writes the ones of a namespace by their name', () => {
    const element = new ServerElement();
    expect(element.hasAttributes()).toBe(false);
    element.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', '#icon');

    expect(element.hasAttributes()).toBe(true);
    expect(element.getAttribute('xlink:href')).toBe('#icon');
  });

  it('reads and removes the attributes of a namespace by their local name, written with the prefix the HTML has', () => {
    const XLINK = 'http://www.w3.org/1999/xlink';
    const element = new ServerElement();
    element.setAttributeNS(XLINK, 'href', '#icon');
    element.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:lang', 'it');
    element.setAttributeNS(null, 'width', '4');

    expect(element.getAttributeNames()).toEqual(['xlink:href', 'xml:lang', 'width']);
    expect(element.getAttributeNS(XLINK, 'href')).toBe('#icon');
    expect(element.getAttributeNS(null, 'href')).toBeNull();
    expect(element.getAttributeNS(null, 'width')).toBe('4');
    element.removeAttributeNS(XLINK, 'href');
    expect(element.hasAttributeNS(XLINK, 'href')).toBe(false);
    expect(element.hasAttributeNS('http://www.w3.org/XML/1998/namespace', 'lang')).toBe(true);
  });

  it('listens to no event and dispatches none', () => {
    const element = new ServerElement();

    expect(element.addEventListener()).toBeUndefined();
    expect(element.removeEventListener()).toBeUndefined();
    expect(element.dispatchEvent()).toBe(true);
  });
});
