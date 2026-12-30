// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { activeElement, autofocus, focusOn, startFrom } from './focus.utils';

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

afterEach(() => document.body.replaceChildren());

describe('focusOn()', () => {
  it('gives the focus to an element, made focusable when it is not, found by activeElement() in its shadow root', () => {
    const heading = document.createElement('h2');
    hostOf(heading);
    focusOn(heading);
    expect(activeElement()).toBe(heading);
    expect(heading.getAttribute('tabindex')).toBe('-1');

    const button = document.body.appendChild(document.createElement('button'));
    focusOn(button);
    expect(activeElement()).toBe(button);
    expect(button.hasAttribute('tabindex')).toBe(false);
  });

  it('gives the focus back to the document without an element of HTML', () => {
    const button = document.body.appendChild(document.createElement('button'));
    for (const target of [null, undefined, document.createElementNS('http://www.w3.org/2000/svg', 'svg')]) {
      button.focus();
      focusOn(target);
      expect(activeElement()).toBe(document.body);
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
      expect(activeElement()).toBe(target);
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
    expect(activeElement()).toBe(document.body);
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
    expect(activeElement()).toBe(inner);
    // the one holding it already
    expect(autofocus(document)).toBe(true);
    expect(activeElement()).toBe(inner);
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
    expect(activeElement()).toBe(field);
  });

  it('takes a host giving the focus to an element of its shadow root', () => {
    const input = document.createElement('input');
    const host = hostOf(input);
    host.setAttribute('autofocus', '');
    host.focus = () => input.focus();
    expect(autofocus(document)).toBe(true);
    expect(activeElement()).toBe(input);
  });
});
