// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { focusedElement, holdsFocus } = await import('./harness.utils');

describe('holdsFocus', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('tells the focus on the element, on a descendant, or in the shadow root of a descendant', () => {
    const container = document.body.appendChild(document.createElement('div'));
    container.tabIndex = -1;
    const host = container.appendChild(document.createElement('span'));
    const inner = host.attachShadow({ mode: 'open' }).appendChild(document.createElement('button'));
    const outside = document.body.appendChild(document.createElement('button'));

    container.focus();
    expect(holdsFocus(container)).toBe(true);
    inner.focus();
    expect(holdsFocus(container)).toBe(true);
    expect(holdsFocus(host)).toBe(true);
    outside.focus();
    expect(holdsFocus(container)).toBe(false);
  });
});

describe('focusedElement', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('gives the element holding the focus, null when the body is active', () => {
    const button = document.body.appendChild(document.createElement('button'));

    expect(focusedElement()).toBeNull();
    button.focus();
    expect(focusedElement()).toBe(button);
  });
});
