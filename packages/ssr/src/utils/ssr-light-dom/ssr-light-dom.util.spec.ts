import { describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  const { loadServerDom } = await import('@xaendar/ssr/dom');
  loadSignals();
  loadServerDom();
});

const { _getComponentRuntime, CustomElement } = await import('@xaendar/core');
const { _createServerRuntime, _runOnServer } = await import('../server-runtime/server-runtime.util');
const { _ssrEnterLightDom, _ssrLeaveLightDom } = await import('./ssr-light-dom.util');

class LightProbeElement extends CustomElement { }
customElements.define('light-probe', LightProbeElement);

describe('_ssrEnterLightDom', () => {
  it('makes a component the parent of its light DOM, returning the parent around it, which _ssrLeaveLightDom puts back', () => {
    const runtime = _createServerRuntime(undefined);
    const element = new LightProbeElement();
    const document = runtime.parent;

    _runOnServer(runtime, () => {
      const parent = _ssrEnterLightDom(element);
      expect(parent).toBe(document);
      expect(runtime.parent).toBe(element);
      _ssrLeaveLightDom(parent);
    });

    expect(runtime.parent).toBe(document);
  });

  it('leaves the parent as it is for a component written as an element without shadow root', () => {
    const runtime = _createServerRuntime(undefined);
    const document = runtime.parent;

    expect(_runOnServer(runtime, () => _ssrEnterLightDom(undefined))).toBe(document);
    expect(runtime.parent).toBe(document);
  });

  it('does nothing outside of a page', () => {
    const browser = _getComponentRuntime();

    expect(_ssrEnterLightDom(new LightProbeElement())).toBeUndefined();
    _ssrLeaveLightDom(undefined);
    expect(browser).not.toHaveProperty('parent');
  });
});
