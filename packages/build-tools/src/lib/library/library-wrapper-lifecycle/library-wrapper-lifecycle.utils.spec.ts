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
  it('destroys the element, then the components in the shadow roots inside it', () => {
    const calls = new Array<string>();
    const createComponent = (name: string, inside: readonly object[] = []) => ({
      [Symbol.for('xaendar.discard')]: () => calls.push(name),
      shadowRoot: { querySelectorAll: () => inside }
    });
    discard(createComponent('card', [{ shadowRoot: null }, createComponent('button', [createComponent('icon')]), createComponent('menu')]));

    expect(calls).toEqual(['card', 'button', 'icon', 'menu']);
  });
});
