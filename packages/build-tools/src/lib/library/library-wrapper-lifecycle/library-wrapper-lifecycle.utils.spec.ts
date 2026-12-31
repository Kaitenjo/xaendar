// @vitest-environment happy-dom
import { WRAPPED_ATTRIBUTE } from '@xaendar/internals';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIFECYCLE_MODULE } from './library-wrapper-lifecycle.utils';

/**
 * What the wrappers import from the module.
 */
type Lifecycle = {
  start(element: object): void;
  discard(element: object): void;
};

const { discard, start } = await import(/* @vite-ignore */ `data:text/javascript,${encodeURIComponent(LIFECYCLE_MODULE)}`) as Lifecycle;

/**
 * Creates what the module reads of an element.
 *
 * @param element - What differs from an element of a component in the page, waiting for its wrapper.
 * @returns The element, with its attributes and the times it was connected.
 */
function createElement(element: object = {}) {
  const attributes = new Set([WRAPPED_ATTRIBUTE]);
  return {
    attributes,
    isConnected: true,
    hasAttribute: (name: string) => attributes.has(name),
    removeAttribute: (name: string) => attributes.delete(name),
    connectedCallback: vi.fn(),
    ...element
  };
}

describe('start()', () => {
  beforeEach(() => {
    vi.stubGlobal('customElements', {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('connects an element that waited for its inputs, once', () => {
    const element = createElement();
    start(element);
    start(element);

    expect(element.attributes.size).toBe(0);
    expect(element.connectedCallback).toHaveBeenCalledOnce();
  });

  it('leaves to the browser an element out of the page, or whose class is not loaded yet', () => {
    const outside = createElement({ isConnected: false });
    const undefinedYet = createElement({ connectedCallback: undefined });
    start(outside);
    start(undefinedYet);

    expect(outside.connectedCallback).not.toHaveBeenCalled();
    expect([outside.attributes.size, undefinedYet.attributes.size]).toEqual([0, 0]);
  });

  it('keeps the element waiting on a server', () => {
    vi.stubGlobal('customElements', undefined);
    const element = createElement();
    start(element);

    expect(element.attributes.size).toBe(1);
    expect(element.connectedCallback).not.toHaveBeenCalled();
  });

  it('reports the error of a component, so that the framework goes on', () => {
    const reportError = vi.fn();
    vi.stubGlobal('reportError', reportError);
    const error = new Error('render');
    start(createElement({ connectedCallback: () => { throw error; } }));

    expect(reportError).toHaveBeenCalledExactlyOnceWith(error);
  });
});

describe('discard()', () => {
  /**
   * Creates an element told to be destroyed as a component is, recording its name.
   */
  function createComponent(name: string, calls: string[], inside: readonly Element[] = []): Element {
    const element = Object.assign(document.createElement(`x-${name}`), { [Symbol.for('xaendar.discard')]: () => calls.push(name) });
    element.attachShadow({ mode: 'open' }).append(...inside);
    return element;
  }

  it('destroys the element, then the components in the shadow roots inside it', () => {
    const calls = new Array<string>();
    discard(createComponent('card', calls, [document.createElement('p'), createComponent('button', calls, [createComponent('icon', calls)]), createComponent('menu', calls)]));

    expect(calls).toEqual(['card', 'button', 'icon', 'menu']);
  });

  it('destroys them beside a form whose fields are named shadowRoot, which takes them for its own', () => {
    const calls = new Array<string>();
    const form = document.createElement('form');
    // What a browser answers for two of them, and happy-dom does not
    Object.defineProperty(form, 'shadowRoot', { value: form.getElementsByTagName('input') });
    discard(createComponent('card', calls, [form, createComponent('button', calls)]));

    expect(calls).toEqual(['card', 'button']);
  });
});
