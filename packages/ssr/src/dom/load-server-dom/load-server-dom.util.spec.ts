import { _setReactivityHost, effect, resource, signal, watch } from '@xaendar/reactivity';
import { loadSignals } from '@xaendar/signals';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ServerCustomElementRegistry } from '../server-custom-element-registry/server-custom-element-registry';
import { ServerHTMLElement } from '../server-html-element/server-html-element';
import { loadServerDom } from './load-server-dom.util';

describe('loadServerDom', () => {
  // The globals of Node, so that the ones the server DOM adds are removed after each test
  const nodeGlobals = new Set(Reflect.ownKeys(globalThis));

  afterEach(() => {
    vi.unstubAllGlobals();
    _setReactivityHost(undefined);
    const added = Reflect.ownKeys(globalThis).filter(key => !nodeGlobals.has(key));
    for (let i = 0; i < added.length; i++) {
      Reflect.deleteProperty(globalThis, added[i]);
    }
  });

  it('installs HTMLElement and customElements of the server DOM', () => {
    vi.stubGlobal('HTMLElement', undefined);
    vi.stubGlobal('customElements', undefined);

    loadServerDom();

    expect(globalThis.HTMLElement).toBe(ServerHTMLElement);
    expect(globalThis.customElements).toBeInstanceOf(ServerCustomElementRegistry);
  });

  it('installs the classes of the native HTML elements as HTMLElement, which customElementOf extends', () => {
    vi.stubGlobal('HTMLElement', undefined);

    loadServerDom();

    expect(globalThis.HTMLButtonElement).toBe(ServerHTMLElement);
    expect(globalThis.HTMLHeadingElement).toBe(ServerHTMLElement);
    expect(globalThis.HTMLVideoElement).toBe(ServerHTMLElement);
  });

  it('refuses, built for production, a process where another copy of the package installed the server DOM', async () => {
    loadServerDom();
    vi.resetModules();
    const other = await import('./load-server-dom.util');
    // The dev server and the tests evaluate the same application again
    for (const dev of [undefined, true]) {
      vi.stubGlobal('__XAENDAR_DEV__', dev);
      expect(() => other.loadServerDom()).not.toThrow();
    }

    vi.stubGlobal('__XAENDAR_DEV__', false);
    expect(() => other.loadServerDom()).toThrow('This process already renders another application');
    // The same copy, and a DOM that is not the one of the server
    expect(() => loadServerDom()).not.toThrow();
    vi.stubGlobal('customElements', {});
    expect(() => other.loadServerDom()).not.toThrow();
  });

  it('keeps the globals already there', () => {
    const element = class { };
    const registry = {};
    vi.stubGlobal('HTMLElement', element);
    vi.stubGlobal('customElements', registry);
    vi.stubGlobal('HTMLButtonElement', class { });
    const button = globalThis.HTMLButtonElement;

    loadServerDom();

    expect(globalThis.HTMLElement).toBe(element);
    expect(globalThis.customElements).toBe(registry);
    expect(globalThis.HTMLButtonElement).toBe(button);
    expect(globalThis.HTMLInputElement).toBe(element);
  });

  describe('evaluated again', () => {
    const DEV_SERVER = Symbol.for('xaendar.devServer');

    /**
     * Installs the server DOM of another evaluation of the module, then calls the one of this evaluation.
     *
     * @param devServer - Whether the dev server renders.
     * @returns The globals the first evaluation installed.
     */
    async function reload(devServer: boolean): Promise<{ customElements: unknown, HTMLElement: unknown }> {
      vi.stubGlobal('HTMLElement', undefined);
      vi.stubGlobal('customElements', undefined);
      Reflect.set(globalThis, DEV_SERVER, devServer && 'http://localhost:5173');
      vi.resetModules();
      const previous = await import('./load-server-dom.util');
      previous.loadServerDom();
      const { customElements, HTMLElement } = globalThis;
      loadServerDom();
      return { customElements, HTMLElement };
    }

    it('replaces the server DOM left by the dev server before it restarted', async () => {
      class Area { }
      vi.stubGlobal('HTMLAreaElement', Area);

      await reload(true);

      expect(globalThis.customElements).toBeInstanceOf(ServerCustomElementRegistry);
      expect(globalThis.CustomElementRegistry).toBe(ServerCustomElementRegistry);
      expect(globalThis.HTMLElement).toBe(ServerHTMLElement);
      expect(globalThis.HTMLButtonElement).toBe(ServerHTMLElement);
      expect(globalThis.HTMLAreaElement).toBe(Area);
    });

    it('keeps the one of an application that restarts nothing', async () => {
      const { customElements, HTMLElement } = await reload(false);

      expect(globalThis.customElements).toBe(customElements);
      expect(globalThis.HTMLElement).toBe(HTMLElement);
    });

    it('keeps its own when the dev server evaluates the entry again, and the DOM of the tests', () => {
      Reflect.set(globalThis, DEV_SERVER, true);
      vi.stubGlobal('customElements', undefined);
      loadServerDom();
      const { customElements } = globalThis;

      loadServerDom();
      expect(globalThis.customElements).toBe(customElements);

      const emulated = {};
      vi.stubGlobal('customElements', emulated);
      loadServerDom();
      expect(globalThis.customElements).toBe(emulated);
    });
  });

  /**
   * Creates what a module may create as it is imported, with no component around.
   *
   * @returns What was called.
   */
  function createInModule(): string[] {
    const called: string[] = [];
    const source = signal(1);
    const stops = [
      effect(() => void called.push('effect')),
      watch(source, () => void called.push('watch'), { owner: null, immediate: true })
    ];
    const rates = resource(() => 1, () => void called.push('resource'), { owner: null });
    called.push(rates.status());
    stops.forEach(stop => stop());
    rates[Symbol.dispose]();
    return called;
  }

  it('keeps the effects, the watches and the resources of a module from running', () => {
    loadSignals();

    loadServerDom();

    expect(createInModule()).toEqual(['idle']);
  });

  it('lets them run where a DOM is, as in a test emulating it', () => {
    loadSignals();
    vi.stubGlobal('document', {});

    loadServerDom();

    expect(createInModule()).toEqual(['effect', 'watch', 'resource', 'resolved']);
  });
});
