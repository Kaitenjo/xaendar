// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { findInitialFocus } from './initial-focus.utils';

/**
 * A container whose component holds the HTML given in its shadow root.
 */
function containerOf(html: string): HTMLElement {
  const container = document.body.appendChild(document.createElement('div'));
  container.appendChild(document.createElement('p')).attachShadow({ mode: 'open' }).innerHTML = html;
  return container;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('findInitialFocus', () => {
  it('gives the first element with autofocus of the shadow roots, or the first one the Tab key reaches', () => {
    const container = containerOf('<button id="a">a</button><input id="b" autofocus>');

    expect(findInitialFocus(container, true)?.id).toBe('b');
    expect(findInitialFocus(container, false)?.id).toBe('a');
    expect(findInitialFocus(containerOf('<button id="c">c</button>'), true)?.id).toBe('c');
  });

  it('gives nothing without an element to focus', () => {
    expect(findInitialFocus(containerOf('text'), true)).toBeUndefined();
  });
});
