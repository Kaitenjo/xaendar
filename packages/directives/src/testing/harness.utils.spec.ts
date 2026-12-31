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

  it('tells the focus on an element projected into a slot of the element', () => {
    const host = document.body.appendChild(document.createElement('div'));
    const container = host.attachShadow({ mode: 'open' }).appendChild(document.createElement('div'));
    container.appendChild(document.createElement('slot'));
    const projected = host.appendChild(document.createElement('button'));

    projected.focus();
    expect(holdsFocus(container)).toBe(true);
    expect(holdsFocus(host)).toBe(true);
  });

  it('climbs past a form with fields named as what it reads, which the browser gives in place of its members', () => {
    const container = document.body.appendChild(document.createElement('div'));
    const form = container.appendChild(document.createElement('form'));
    const field = form.appendChild(document.createElement('input'));
    for (const name of ['parentElement', 'shadowRoot', 'getRootNode']) {
      Object.defineProperty(form, name, { configurable: true, value: field });
    }

    field.focus();
    expect(holdsFocus(container)).toBe(true);
    expect(holdsFocus(document.createElement('div'))).toBe(false);
  });

  it('climbs past a host assigning the focused element to none of its slots', () => {
    const container = document.body.appendChild(document.createElement('div'));
    const host = container.appendChild(document.createElement('div'));
    host.attachShadow({ mode: 'open' });
    const child = host.appendChild(document.createElement('button'));

    child.focus();
    expect(holdsFocus(container)).toBe(true);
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
