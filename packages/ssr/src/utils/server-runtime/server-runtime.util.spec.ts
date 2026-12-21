import { describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  const { loadServerDom } = await import('@xaendar/ssr/dom');
  loadSignals();
  loadServerDom();
});

import type { ServerShadowRoot } from '../../dom/types/server-shadow-root.type';

const { _getComponentRuntime, CustomElement, createScope } = await import('@xaendar/core');
const { _createServerRuntime, _renderInTree, _runOnServer } = await import('./server-runtime.util');

class ProbeElement extends CustomElement { }
customElements.define('runtime-probe', ProbeElement);

describe('_createServerRuntime', () => {
  it('constructs a component of a scope in the registry of the scope, as the browser creates it', () => {
    class ScopedProbeElement extends CustomElement { }
    const scope = createScope('runtime-scope', { elements: { 'scoped-probe': ScopedProbeElement } });
    const runtime = _createServerRuntime(undefined);

    const { element } = runtime.createComponent(() => undefined as never, ScopedProbeElement, { target: undefined as never, scope });

    expect(element.localName).toBe('scoped-probe');
    expect(element.customElementRegistry).toBe(scope.registry);
    expect(() => new ScopedProbeElement()).toThrow('Illegal constructor');
  });

  it('creates a runtime whose effects do not run and whose components are constructed without being rendered', () => {
    const fn = vi.fn();
    const runtime = _createServerRuntime(undefined);

    const stop = runtime.effect(fn);
    const ref = runtime.createComponent(() => undefined as never, ProbeElement, { target: undefined as never });

    expect(fn).not.toHaveBeenCalled();
    expect((stop as () => void)()).toBeUndefined();
    expect(ref.element).toBeInstanceOf(ProbeElement);
    expect(ref.destroy()).toBeUndefined();
  });

  it('registers no handler with onLeave', () => {
    const runtime = _createServerRuntime(undefined);
    const element = {} as Element;

    expect(runtime.onLeave(element, vi.fn())).toBeUndefined();
    expect(Object.getOwnPropertySymbols(element)).toEqual([]);
  });

  it('reads the transfer state of the page, its own keys only', () => {
    const runtime = _createServerRuntime({ product: 42 });

    expect(runtime.getTransferState('product')).toBe(42);
    expect(runtime.getTransferState('toString')).toBeUndefined();
    expect(_createServerRuntime(undefined).getTransferState('product')).toBeUndefined();
  });

  it('holds the nonce of the response and the inline styles of the page around its root', () => {
    expect(_createServerRuntime(undefined, 'n')).toMatchObject({ nonce: 'n', styles: { blocks: null } });
    expect(_createServerRuntime(undefined).nonce).toBeUndefined();
  });

  it('gives each page a document of its own, the parent of its root', () => {
    const { parent } = _createServerRuntime(undefined);

    expect(parent).toMatchObject({ nodeType: 9, parentNode: null });
    expect((parent as unknown as Record<symbol, unknown>)[Symbol.for('xaendar.page')]).toBeUndefined();
    expect(_createServerRuntime(undefined).parent).not.toBe(parent);
  });
});

describe('_renderInTree', () => {
  it('renders with the inline styles of the tree and the node its elements are written into, putting the ones around back, also when the rendering throws', () => {
    const runtime = _createServerRuntime(undefined);
    const page = runtime.styles;
    const { parent } = runtime;
    const tree = { blocks: null };
    const root = new ProbeElement().shadowRoot as unknown as ServerShadowRoot;

    const seen = _runOnServer(runtime, () => _renderInTree(tree, root, () => [runtime.styles, runtime.parent]));
    _runOnServer(runtime, () => expect(() => _renderInTree(tree, root, () => {
      throw new Error('render failed');
    })).toThrow('render failed'));

    expect(seen).toEqual([tree, root]);
    expect(runtime.styles).toBe(page);
    expect(runtime.parent).toBe(parent);
  });

  it('only renders outside of a page, without styles', () => {
    const browser = _getComponentRuntime();

    expect(_renderInTree(undefined, undefined as never, () => 'html')).toBe('html');
    expect(browser).not.toHaveProperty('styles');
    expect(browser).not.toHaveProperty('parent');
  });
});

describe('_runOnServer', () => {
  it('runs the code with the runtime of the page', () => {
    const runtime = _createServerRuntime({ product: 42 });

    expect(_runOnServer(runtime, () => _getComponentRuntime())).toBe(runtime);
  });

  it('returns what the code returns and puts the previous runtime back, also when the code throws', () => {
    const browser = _getComponentRuntime();
    const runtime = _createServerRuntime(undefined);

    expect(_runOnServer(runtime, () => 'html')).toBe('html');
    expect(() => _runOnServer(runtime, () => {
      throw new Error('render failed');
    })).toThrow('render failed');
    expect(_getComponentRuntime()).toBe(browser);
  });
});
