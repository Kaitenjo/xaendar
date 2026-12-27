// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { _Context } from '../../types/context.type';
import type { NodeStrategy } from '../../types/node-strategy.type';
import { enterTryScope, isInTryScope } from '../../utils/try-scope/try-scope.util';
import { TryScope } from './try-scope';

const HTML_NS = 'http://www.w3.org/1999/xhtml';

const context = (name: string) => ({ name }) as unknown as _Context;

const element = { localName: 'x-child' } as unknown as Element;

const parentNode = { localName: 'div' } as unknown as Element;

/**
 * Mounts the element in a scope with a strategy whose `mount` runs a function.
 */
const mountWith = (scope: TryScope, mount: () => unknown) => scope.mount({ mount } as unknown as NodeStrategy, element, parentNode, null);

describe('TryScope', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    // A test failing halfway leaves its scope open
    enterTryScope(undefined);
  });

  it('is the one running from its creation until it is closed, which gives back the one holding it', () => {
    expect(isInTryScope()).toBe(false);
    const outer = new TryScope();
    const inner = new TryScope();
    inner.close();

    expect(enterTryScope(outer)).toBe(outer);
    outer.close();
    expect(isInTryScope()).toBe(false);
  });

  describe('collect', () => {
    it('keeps the contexts in the order of their creation, in the scopes holding it too', () => {
      const [first, second, third] = [context('first'), context('second'), context('third')];
      const outer = new TryScope();
      outer.collect(first);
      const inner = new TryScope();
      inner.collect(second);
      inner.close();
      outer.collect(third);
      outer.close();

      expect(inner.contexts).toEqual([second]);
      expect(outer.contexts).toEqual([first, second, third]);
    });
  });

  describe('createElement', () => {
    it('constructs a custom element by its class, throwing the error of its constructor, and leaves the others to the caller', () => {
      const failure = new Error('constructor');
      class Working extends HTMLElement { }
      customElements.define('x-try-working', Working);
      customElements.define('x-try-failing', class extends HTMLElement {
        constructor() {
          super();
          throw failure;
        }
      });
      const scope = new TryScope();

      expect(scope.createElement('x-try-working', undefined, undefined)).toBeInstanceOf(Working);
      expect(() => scope.createElement('x-try-failing', undefined, undefined)).toThrow(failure);
      expect(scope.createElement('section', undefined, undefined)).toBeUndefined();
      expect(scope.createElement('button', 'x-try-undefined', undefined)).toBeUndefined();
    });

    it('constructs a customized built-in element by the class of its selector', () => {
      class Copy extends HTMLButtonElement { }
      customElements.define('x-try-copy', Copy, { extends: 'button' });

      expect(new TryScope().createElement('button', 'x-try-copy', undefined)).toBeInstanceOf(Copy);
    });

    it('throws the error the constructor of a component of a scope reports, which the browser no longer does', () => {
      const failure = new Error('scoped constructor');
      const registry = { get: () => class { } } as unknown as CustomElementRegistry;
      const createElement = vi.spyOn(document, 'createElement').mockImplementation(() => {
        const event = new ErrorEvent('error', { error: failure, cancelable: true });
        window.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
        return document.createElementNS(HTML_NS, 'span') as HTMLElement;
      });
      const scope = new TryScope();

      expect(() => scope.createElement('acme-failing', undefined, registry)).toThrow(failure);
      createElement.mockImplementation(() => document.createElementNS(HTML_NS, 'acme-working') as HTMLElement);
      expect(scope.createElement('acme-working', undefined, registry)?.localName).toBe('acme-working');
      expect(createElement).toHaveBeenLastCalledWith('acme-working', { customElementRegistry: registry });
      expect(scope.createElement('acme-plain', undefined, { get: () => undefined } as unknown as CustomElementRegistry)).toBeUndefined();
    });

    it('stops listening to the errors of window when the creation of an element of a scope throws', () => {
      const failure = new Error('creation');
      const registry = { get: () => class { } } as unknown as CustomElementRegistry;
      const removeEventListener = vi.spyOn(window, 'removeEventListener');
      vi.spyOn(document, 'createElement').mockImplementation(() => {
        throw failure;
      });

      expect(() => new TryScope().createElement('acme-throwing', undefined, registry)).toThrow(failure);
      expect(removeEventListener).toHaveBeenCalledWith('error', expect.any(Function));
    });
  });

  describe('mount', () => {
    it('throws the error of the component once the element is mounted, whatever is thrown', () => {
      const scope = new TryScope();
      const steps = new Array<string>();
      let thrown: unknown = 'nothing';
      try {
        mountWith(scope, () => {
          scope.connect(() => {
            throw undefined;
          });
          steps.push('mounted');
        });
      } catch (error) {
        thrown = error;
      }

      expect(steps).toEqual(['mounted']);
      expect(thrown).toBeUndefined();
      expect(() => mountWith(scope, () => scope.connect(() => steps.push('connected')))).not.toThrow();
      expect(steps).toEqual(['mounted', 'connected']);
    });

    it('gives the element holding the one mounted its connection back, also when mounting throws', () => {
      const scope = new TryScope();
      const failure = new Error('component');
      const broken = new Error('mount');

      expect(() => mountWith(scope, () => {
        expect(() => mountWith(scope, () => {
          throw broken;
        })).toThrow(broken);
        scope.connect(() => {
          throw failure;
        });
      })).toThrow(failure);
    });
  });

  describe('connect', () => {
    it('runs a component the template mounts inside the @try, and one inserted by its code outside of it', () => {
      const scope = new TryScope();
      const failure = new Error('inserted by code');
      const inside = vi.fn(() => isInTryScope());

      mountWith(scope, () => scope.connect(() => {
        inside();
        // A component the code of this one inserts by itself
        expect(() => scope.connect(() => {
          inside();
          throw failure;
        })).toThrow(failure);
        inside();
      }));

      expect(inside.mock.results.map(result => result.value)).toEqual([true, false, true]);
    });
  });
});
