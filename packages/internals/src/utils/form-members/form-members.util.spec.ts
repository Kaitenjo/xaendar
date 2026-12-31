// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { membersOf } from './form-members.util';

/**
 * Hides members of a form as the browser does when it holds fields of those names.
 */
function hide(form: HTMLFormElement, ...names: string[]): void {
  for (let i = 0; i < names.length; i++) {
    Object.defineProperty(form, names[i], { configurable: true, value: document.createElement('input') });
  }
}

describe('membersOf()', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('gives a node itself, and nothing for no node, but a view for a form', () => {
    const section = document.createElement('section');
    const form = document.createElement('form');

    expect(membersOf(section)).toBe(section);
    expect(membersOf(window)).toBe(window);
    expect(membersOf(null)).toBeNull();
    expect(membersOf(undefined)).toBeUndefined();
    expect(membersOf(form) === form).toBe(false);
  });

  it('reads the members of a form its fields hide, and the ones they do not', () => {
    const section = document.createElement('section');
    const form = section.appendChild(document.createElement('form'));
    const next = section.appendChild(document.createElement('p'));
    const field = form.appendChild(document.createElement('input'));
    form.setAttribute('title', 'a');
    hide(form, 'parentNode', 'nextSibling', 'firstChild', 'localName', 'getAttribute', 'insertBefore');
    const members = membersOf(form);

    expect(form.firstChild).not.toBe(field);
    expect(members.parentNode).toBe(section);
    expect(members.nextSibling).toBe(next);
    expect(members.firstChild).toBe(field);
    expect(members.localName).toBe('form');
    expect(members.getAttribute('title')).toBe('a');
    expect(members.hasAttribute('title')).toBe(true);
    expect(members.nodeType).toBe(Node.ELEMENT_NODE);
    const text = document.createTextNode('b');
    members.insertBefore(text, field);
    expect(field.previousSibling).toBe(text);
  });

  it('gives the element itself on the server, whose elements all have one class', () => {
    const form = document.createElement('form');
    vi.stubGlobal('HTMLFormElement', HTMLElement);

    expect(membersOf(form) === form).toBe(true);
  });
});
