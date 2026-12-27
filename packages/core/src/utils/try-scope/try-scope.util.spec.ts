import { afterEach, describe, expect, it, vi } from 'vitest';
import { TryScope } from '../../models/try-scope/try-scope';
import type { _Context } from '../../types/context.type';
import type { NodeStrategy } from '../../types/node-strategy.type';
import { captureContext, connectChild, createElementInTry, enterTryScope, isInTryScope, runConnection, suspendTryScope } from './try-scope.util';

const context = (name: string) => ({ name }) as unknown as _Context;

const element = { localName: 'x-child' } as unknown as Element;

const parentNode = { localName: 'div' } as unknown as Element;

/**
 * Mounts the element with a strategy whose `mount` runs a function.
 */
const mountWith = (mount: () => unknown) => connectChild({ mount } as unknown as NodeStrategy, element, parentNode, null);

describe('try scope', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    enterTryScope(undefined);
  });

  describe('enterTryScope', () => {
    it('returns the scope that was running, to give back', () => {
      const scope = new TryScope();

      expect(enterTryScope(undefined)).toBe(scope);
      expect(isInTryScope()).toBe(false);
      expect(enterTryScope(scope)).toBeUndefined();
      expect(isInTryScope()).toBe(true);
    });
  });

  describe('suspendTryScope', () => {
    it('leaves the @try for the code of no owner, or of one the content did not create, until its scope is given back', () => {
      const scope = new TryScope();
      for (const owner of [null, context('outside')]) {
        const suspended = suspendTryScope(owner);

        expect(suspended).toBe(scope);
        expect(isInTryScope()).toBe(false);
        enterTryScope(suspended);
        expect(isInTryScope()).toBe(true);
      }
    });

    it('stays in the @try for the code of an owner its content created', () => {
      const scope = new TryScope();
      const owner = context('inside');
      captureContext(owner);

      expect(suspendTryScope(owner)).toBe(scope);
      expect(isInTryScope()).toBe(true);
    });

    it('changes nothing outside of any @try', () => {
      expect(suspendTryScope(context('outside'))).toBeUndefined();
      expect(isInTryScope()).toBe(false);
    });
  });

  describe('captureContext', () => {
    it('hands the context to the @try running, and to none outside of them', () => {
      const [first, after] = [context('first'), context('after')];
      const scope = new TryScope();
      captureContext(first);
      scope.close();
      captureContext(after);

      expect(scope.contexts).toEqual([first]);
    });
  });

  describe('createElementInTry', () => {
    it('constructs a custom element by its class inside a @try alone', () => {
      class Defined { }
      vi.stubGlobal('customElements', { get: (name: string) => name === 'x-defined' ? Defined : undefined });

      expect(createElementInTry('x-defined', undefined, undefined)).toBeUndefined();
      const scope = new TryScope();
      expect(createElementInTry('x-defined', undefined, undefined)).toBeInstanceOf(Defined);
      expect(createElementInTry('x-plain', undefined, undefined)).toBeUndefined();
      scope.close();
    });
  });

  describe('connectChild', () => {
    it('mounts the element with the strategy it was got with, inside and outside of a @try', () => {
      const mount = vi.fn();
      const anchor = { nodeType: 8 } as unknown as Comment;
      connectChild({ mount } as unknown as NodeStrategy, element, parentNode, anchor);
      const scope = new TryScope();
      connectChild({ mount } as unknown as NodeStrategy, element, parentNode, null);
      scope.close();

      expect(mount.mock.calls).toEqual([[element, parentNode, anchor], [element, parentNode, null]]);
    });
  });

  describe('runConnection', () => {
    it('lets the error of a component through outside of a @try', () => {
      const failure = new Error('child');

      expect(() => mountWith(() => runConnection(() => {
        throw failure;
      }))).toThrow(failure);
    });

    it('hands the error of a component a template mounts inside a @try to the template, which throws it once mounted', () => {
      const failure = new Error('child');
      const mounted = vi.fn();
      const scope = new TryScope();

      expect(() => mountWith(() => {
        runConnection(() => {
          throw failure;
        });
        mounted();
      })).toThrow(failure);
      expect(mounted).toHaveBeenCalledOnce();
      scope.close();
    });
  });
});
