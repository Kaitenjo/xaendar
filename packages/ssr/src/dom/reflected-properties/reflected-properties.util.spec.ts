import { describe, expect, it } from 'vitest';
import { ServerElement } from '../server-element/server-element';

/**
 * Creates an element, typed as the one of a browser, whose members the code of a directive uses.
 */
function createElement(localName = 'div'): HTMLElement {
  const element = new ServerElement();
  element.localName = localName;
  return element as unknown as HTMLElement;
}

/**
 * Lists the attributes of an element.
 */
const attributes = (element: HTMLElement) => element.getAttributeNames().map(name => `${name}=${element.getAttribute(name)}`);

describe('the properties of an element of the server', () => {
  it('write the role and the ARIA attributes, null removing them', () => {
    const element = createElement();
    expect([element.role, element.ariaLabel]).toEqual([null, null]);

    element.role = 'combobox';
    element.ariaLabel = 'City';
    element.ariaHasPopup = 'listbox';
    element.ariaAutoComplete = 'list';
    element.ariaColIndexText = 'one';
    expect(attributes(element)).toEqual(['role=combobox', 'aria-label=City', 'aria-haspopup=listbox', 'aria-autocomplete=list', 'aria-colindextext=one']);
    expect([element.role, element.ariaLabel]).toEqual(['combobox', 'City']);

    element.role = null;
    element.ariaLabel = undefined as unknown as null;
    expect(attributes(element)).toHaveLength(3);
  });

  it('write the texts, the booleans and the keywords as a browser does', () => {
    const element = createElement();
    expect([element.accessKey, element.contentEditable, element.inert, element.draggable, element.spellcheck, element.translate, element.popover]).toEqual(['', 'inherit', false, false, true, true, null]);

    element.accessKey = 's';
    element.contentEditable = 'true';
    element.inert = true;
    element.draggable = true;
    element.spellcheck = false;
    element.translate = false;
    element.popover = 'manual';
    expect(attributes(element)).toEqual(['accesskey=s', 'contenteditable=true', 'inert=', 'draggable=true', 'spellcheck=false', 'translate=no', 'popover=manual']);
    expect([element.accessKey, element.contentEditable, element.inert, element.draggable, element.spellcheck, element.translate, element.popover]).toEqual(['s', 'true', true, true, false, false, 'manual']);

    element.inert = false;
    element.draggable = false;
    element.translate = true;
    expect([element.hasAttribute('inert'), element.getAttribute('draggable'), element.translate]).toEqual([false, 'false', true]);
  });

  it('write the tabindex as a whole number, an element the keyboard reaches having 0 without it', () => {
    const element = createElement();
    expect([element.tabIndex, createElement('button').tabIndex]).toEqual([-1, 0]);

    element.tabIndex = 2;
    expect([element.getAttribute('tabindex'), element.tabIndex]).toEqual(['2', 2]);
    element.tabIndex = '1.5' as unknown as number;
    expect(element.tabIndex).toBe(1);
    element.tabIndex = Number.NaN;
    expect(element.tabIndex).toBe(0);
  });

  it('tell what to do instead of a method needing the tree of the page', () => {
    const element = createElement('section');

    expect(() => element.closest('main')).toThrow('closest() needs the tree of the page, which the server does not build (called on <section>): call it in an effect or in a listener, which run in the browser only. What the element shows before the scripts is written with its attributes, classList, style, dataset and textContent.');
    expect(() => element.append('text')).toThrow('append() needs the tree of the page');
  });
});
