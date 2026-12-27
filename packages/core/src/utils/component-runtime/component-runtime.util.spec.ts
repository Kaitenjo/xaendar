// @vitest-environment happy-dom
import { _createEffect as createEffect } from '@xaendar/reactivity';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SET_DIRECTIVE_ELEMENT } from '../../costants';
import { CustomDirective } from '../../models/custom-directive/custom-directive';
import { CustomElement } from '../../models/custom-element/custom-element';
import type { _ComponentRuntime } from '../../types/component-runtime.type';
import { createComponent } from '../component-creation/component-creation.util';
import { EMPTY_LAYOUT, _scope } from '../context/context.util';
import { onLeave } from '../on-leave/on-leave.util';
import { _defineRender } from '../render-registry/render-registry.util';
import { _readPageTransferState } from '../transfer-state/transfer-state.util';
import { _getComponentRuntime, _setComponentRuntime } from './component-runtime.util';

class ProbeElement extends CustomElement { }
_defineRender(ProbeElement, () => _scope(null, EMPTY_LAYOUT));
customElements.define('runtime-probe', ProbeElement);

class ProbeDirective extends CustomDirective { }

/**
 * A runtime whose effects and components are spies, returning the given disposer and reference.
 */
function createRuntime(): _ComponentRuntime & { stop: () => void } {
  const stop = vi.fn();
  return {
    stop,
    effect: vi.fn(() => stop),
    createComponent: vi.fn(() => ({ element: new ProbeElement(), destroy: vi.fn() })) as unknown as _ComponentRuntime['createComponent'],
    getTransferState: vi.fn(),
    onLeave: vi.fn()
  };
}

describe('component runtime', () => {
  let previous: _ComponentRuntime | undefined;

  afterEach(() => {
    if (previous) {
      _setComponentRuntime(previous);
      previous = undefined;
    }
  });

  it.each([
    [true, 'function'],
    [false, 'undefined']
  ])('adopts the resources of the server only in an application rendered on it: %s', async (hydration, type) => {
    vi.stubGlobal('__XAENDAR_HYDRATION__', hydration);
    vi.resetModules();
    try {
      const runtime = (await import('./component-runtime.util'))._getComponentRuntime();
      expect(typeof runtime.adoptResource).toBe(type);
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });

  it('is the one of the browser by default, which leaves the creation of the components to createComponent and the registration of the handlers to onLeave', () => {
    const runtime = _getComponentRuntime();

    expect(runtime.effect).toBe(createEffect);
    expect(runtime.createComponent).toBeUndefined();
    expect(runtime.getTransferState).toBe(_readPageTransferState);
    expect(runtime.onLeave).toBeUndefined();
  });

  it('returns the runtime it replaces', () => {
    const browser = _getComponentRuntime();
    const runtime = createRuntime();

    previous = _setComponentRuntime(runtime);

    expect(previous).toBe(browser);
    expect(_getComponentRuntime()).toBe(runtime);
  });

  it('creates the effects and the components of a component through the runtime in use', () => {
    const runtime = createRuntime();
    previous = _setComponentRuntime(runtime);
    const element = new ProbeElement();
    const fn = vi.fn();
    const target = document.createElement('div');

    // Created before the connection, which starts it
    const dispose = element.effect(fn);
    expect(runtime.effect).not.toHaveBeenCalled();
    document.body.appendChild(element);
    const created = createComponent(ProbeElement, { owner: element, target });
    dispose();
    element.remove();

    expect(fn).not.toHaveBeenCalled();
    expect(runtime.effect).toHaveBeenCalledWith(fn, undefined);
    expect(runtime.stop).toHaveBeenCalledTimes(1);
    expect(runtime.createComponent).toHaveBeenCalledWith(expect.any(Function), ProbeElement, { owner: element, target }, element);
    expect(created.element).toBeInstanceOf(ProbeElement);
  });

  it('creates the effects and the components of a custom directive through the runtime in use', () => {
    const runtime = createRuntime();
    previous = _setComponentRuntime(runtime);
    const directive = new ProbeDirective();
    directive[SET_DIRECTIVE_ELEMENT] = document.createElement('div');
    const fn = vi.fn();
    const target = document.createElement('div');

    directive.effect(fn);
    createComponent(ProbeElement, { owner: directive, target });

    expect(fn).not.toHaveBeenCalled();
    expect(runtime.effect).toHaveBeenCalledWith(fn, undefined);
    expect(runtime.createComponent).toHaveBeenCalledWith(expect.any(Function), ProbeElement, { owner: directive, target }, directive);
  });

  it('registers the handlers of onLeave through the runtime in use', () => {
    const runtime = createRuntime();
    previous = _setComponentRuntime(runtime);
    const element = document.createElement('div');
    const handler = vi.fn();

    onLeave(element, handler);

    expect(runtime.onLeave).toHaveBeenCalledWith(element, handler);
  });
});
