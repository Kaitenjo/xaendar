// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deepActiveElement } from '@xaendar/internals/dom';
import { focusInitial, takesFocus } from './initial-focus.utils';

/**
 * A container whose component holds the HTML given in its shadow root.
 */
function containerOf(html: string): HTMLElement {
  const container = document.body.appendChild(document.createElement('div'));
  container.appendChild(document.createElement('p')).attachShadow({ mode: 'open' }).innerHTML = html;
  return container;
}

/**
 * Creates a button of the body.
 */
function button(): HTMLButtonElement {
  return document.body.appendChild(document.createElement('button'));
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('focusInitial', () => {
  it('focuses the first element with autofocus of the shadow roots, or the first one the Tab key reaches', () => {
    const container = containerOf('<button id="a">a</button><input id="b" autofocus>');

    expect(focusInitial(container, true)).toBe(true);
    expect(deepActiveElement()?.id).toBe('b');
    expect(focusInitial(container, false)).toBe(true);
    expect(deepActiveElement()?.id).toBe('a');
    expect(focusInitial(containerOf('<button id="c">c</button>'), true)).toBe(true);
    expect(deepActiveElement()?.id).toBe('c');
  });

  it('goes on to the next element the Tab key reaches from one that does not take the focus', () => {
    const container = containerOf('<button id="a">a</button><button id="b">b</button><input id="c" autofocus>');
    const root = container.firstElementChild!.shadowRoot!;
    for (const id of ['a', 'c']) {
      vi.spyOn(root.querySelector<HTMLElement>(`#${id}`)!, 'focus').mockImplementation(() => undefined);
    }

    expect(focusInitial(container, true)).toBe(true);
    expect(deepActiveElement()?.id).toBe('b');
  });

  it('focuses nothing without an element to focus', () => {
    expect(focusInitial(containerOf('text'), true)).toBe(false);
  });
});

describe('takesFocus', () => {
  it('tells whether the focus moved, on the element or where it moves it', () => {
    const [first, second, third] = [button(), button(), button()];
    second.addEventListener('focus', () => third.focus());
    vi.spyOn(third, 'focus');

    expect([takesFocus(first), takesFocus(first), takesFocus(second)]).toEqual([true, true, true]);
    expect(document.activeElement).toBe(third);
    vi.spyOn(first, 'focus').mockImplementation(() => undefined);
    expect(takesFocus(first)).toBe(false);
  });
});
