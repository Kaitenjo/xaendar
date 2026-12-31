// @vitest-environment happy-dom
import { deepActiveElement } from '@xaendar/internals/dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { autofocus, focusOn, startFrom } from './focus.utils';

/**
 * Appends a host whose open shadow root holds an element.
 *
 * @param element - The element.
 * @returns The host.
 */
function hostOf(element: Element): HTMLElement {
  const host = document.body.appendChild(document.createElement('div'));
  host.attachShadow({ mode: 'open' }).append(element);
  return host;
}

/**
 * Appends a form with fields of the names given, each one in place of the member of the form as in a browser: happy-dom
 * keeps the members.
 *
 * @param names - The names of the fields.
 * @returns The form.
 */
function withFields(...names: string[]): HTMLFormElement {
  const form = document.body.appendChild(document.createElement('form'));
  for (const name of names) {
    const field = form.appendChild(document.createElement('input'));
    field.name = name;
    Object.defineProperty(form, name, { configurable: true, value: field });
  }

  return form;
}

afterEach(() => document.body.replaceChildren());

describe('focusOn()', () => {
  it('gives the focus to an element, made focusable when it is not, in a shadow root too', () => {
    const heading = document.createElement('h2');
    hostOf(heading);
    focusOn(heading);
    expect(deepActiveElement()).toBe(heading);
    expect(heading.getAttribute('tabindex')).toBe('-1');

    const button = document.body.appendChild(document.createElement('button'));
    focusOn(button);
    expect(deepActiveElement()).toBe(button);
    expect(button.hasAttribute('tabindex')).toBe(false);
  });

  it('gives the focus back to the document without an element of HTML', () => {
    const button = document.body.appendChild(document.createElement('button'));
    for (const target of [null, undefined, document.createElementNS('http://www.w3.org/2000/svg', 'svg')]) {
      button.focus();
      focusOn(target);
      expect(deepActiveElement()).toBe(document.body);
    }
  });
});

describe('startFrom()', () => {
  it('gives the focus to an element, without its ring to one that cannot take it', () => {
    const heading = document.createElement('h2');
    const main = document.createElement('main');
    main.tabIndex = -1;
    const button = document.createElement('button');
    for (const [target, focusVisible] of [[heading, false], [main, undefined], [button, undefined]] as const) {
      document.body.append(target);
      vi.spyOn(target, 'matches').mockReturnValue(focusVisible === undefined);
      const focus = vi.spyOn(target, 'focus');
      startFrom(target);
      expect(focus.mock.calls).toEqual([[{ preventScroll: true, focusVisible }]]);
      expect(deepActiveElement()).toBe(target);
    }
  });

  it('takes the focus back from an element showing the ring all the same', () => {
    const heading = document.createElement('h2');
    hostOf(heading);
    vi.spyOn(heading, 'matches').mockImplementation(selector => selector === ':focus-visible');
    const focused = vi.fn();
    heading.addEventListener('focus', focused);
    startFrom(heading);
    expect(focused).toHaveBeenCalledOnce();
    expect(deepActiveElement()).toBe(document.body);
  });
});

describe('a form with fields named as its members', () => {
  it('takes the focus, and lets Tab go on from it', () => {
    // happy-dom shows the ring on it: startFrom() takes the focus away
    for (const [give, active] of [[focusOn, 'form'], [startFrom, 'body']] as const) {
      const form = withFields('hasAttribute', 'setAttribute', 'focus', 'matches', 'tabIndex');
      const focused = vi.fn();
      form.addEventListener('focus', focused);
      give(form);
      expect(focused).toHaveBeenCalledOnce();
      expect(deepActiveElement()!.localName).toBe(active);
      expect(form.getAttribute('tabindex')).toBe('-1');
    }
  });
});

describe('autofocus()', () => {
  it('gives the focus to the first element with autofocus, in the order of the page and at any depth', () => {
    expect(autofocus(document)).toBe(false);
    const inner = document.createElement('input');
    inner.setAttribute('autofocus', '');
    const field = document.createElement('input');
    field.setAttribute('autofocus', '');
    hostOf(hostOf(inner));
    document.body.append(field);
    expect(autofocus(document)).toBe(true);
    expect(deepActiveElement()).toBe(inner);
    // the one holding it already
    expect(autofocus(document)).toBe(true);
    expect(deepActiveElement()).toBe(inner);
  });

  it('skips the elements that do not take it, as in a closed dialog', () => {
    const [closed, field] = [document.createElement('button'), document.createElement('input')];
    for (const element of [closed, field]) {
      element.setAttribute('autofocus', '');
    }

    closed.focus = () => undefined;
    document.body.append(closed);
    expect(autofocus(document)).toBe(false);
    document.body.append(field);
    expect(autofocus(document)).toBe(true);
    expect(deepActiveElement()).toBe(field);
  });

  it('takes a host giving the focus to an element of its shadow root', () => {
    const input = document.createElement('input');
    const host = hostOf(input);
    host.setAttribute('autofocus', '');
    host.focus = () => input.focus();
    expect(autofocus(document)).toBe(true);
    expect(deepActiveElement()).toBe(input);
  });

  it('looks past the forms, one with fields named as what it reads too, which the browser gives in place of its members', () => {
    const form = withFields('hasAttribute', 'shadowRoot');
    const input = form.appendChild(document.createElement('input'));
    input.setAttribute('autofocus', '');
    expect(autofocus(document)).toBe(true);
    expect(deepActiveElement()).toBe(input);
  });
});
