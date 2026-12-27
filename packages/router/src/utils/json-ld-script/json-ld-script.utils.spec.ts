// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Loads the module anew: it creates its policy once.
 */
const load = async () => (await import('./json-ld-script.utils')).writeJsonLd;

/**
 * Makes a script as a page requiring Trusted Types gives it: its `textContent` refuses a string.
 */
const strictScript = () => {
  const script = document.createElement('script');
  const written = new Array<unknown>();
  Object.defineProperty(script, 'textContent', {
    set(value: unknown) {
      if (typeof value === 'string') {
        throw new TypeError("This document requires 'TrustedScript' assignment.");
      }

      written.push(value);
    }
  });
  return { script, written };
};

describe('writeJsonLd', () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());

  it('writes with its policy, created once, where the browser supports Trusted Types', async () => {
    const createPolicy = vi.fn((_name: string, rules: { createScript(text: string): string }) => ({
      createScript: (text: string) => ({ trusted: rules.createScript(text) })
    }));
    vi.stubGlobal('trustedTypes', { createPolicy });
    const writeJsonLd = await load();
    const { script, written } = strictScript();
    writeJsonLd(script, '{"id":1}');
    writeJsonLd(script, '{"id":2}');

    expect(written).toEqual([{ trusted: '{"id":1}' }, { trusted: '{"id":2}' }]);
    expect(createPolicy.mock.calls.map(([name]) => name)).toEqual(['xaendar#json-ld']);
  });

  it('writes a node, which the page accepts, where the Content-Security-Policy does not allow the policy', async () => {
    const createPolicy = vi.fn(() => {
      throw new TypeError('Policy "xaendar#json-ld" disallowed.');
    });
    vi.stubGlobal('trustedTypes', { createPolicy });
    const writeJsonLd = await load();
    const { script } = strictScript();
    writeJsonLd(script, '{"id":1}');
    writeJsonLd(script, '{"id":2}');

    expect(script.innerHTML).toBe('{"id":2}');
    expect(createPolicy).toHaveBeenCalledTimes(1);
  });

  it('writes a node in a browser without Trusted Types', async () => {
    vi.stubGlobal('trustedTypes', undefined);
    const writeJsonLd = await load();
    const { script } = strictScript();
    writeJsonLd(script, '{"id":1}');
    expect(script.innerHTML).toBe('{"id":1}');
  });
});
