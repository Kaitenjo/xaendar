import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const url = '/service-worker.js';

/** Loads the function again, which creates its policy once. */
const load = async () => (await import('./script-url.utils')).toScriptUrl;

beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllGlobals());

describe('toScriptUrl', () => {
  it('trusts the URL with a policy created once, which the Content-Security-Policy lists', async () => {
    const createPolicy = vi.fn((_name: string, { createScriptURL }: { createScriptURL: (url: string) => string }) => ({ createScriptURL: (text: string) => ({ trusted: createScriptURL(text) }) }));
    vi.stubGlobal('trustedTypes', { createPolicy });
    const toScriptUrl = await load();
    expect([toScriptUrl(url), toScriptUrl('/other.js')]).toEqual([{ trusted: url }, { trusted: '/other.js' }]);
    expect(createPolicy.mock.calls.map(([name]) => name)).toEqual(['xaendar#service-worker']);
  });

  it('leaves the URL as it is in a browser without Trusted Types, or where the policy is not allowed', async () => {
    expect((await load())(url)).toBe(url);
    vi.resetModules();
    const createPolicy = vi.fn(() => {
      throw new TypeError('disallowed');
    });
    vi.stubGlobal('trustedTypes', { createPolicy });
    const toScriptUrl = await load();
    expect([toScriptUrl(url), toScriptUrl(url), createPolicy.mock.calls.length]).toEqual([url, url, 1]);
  });
});
