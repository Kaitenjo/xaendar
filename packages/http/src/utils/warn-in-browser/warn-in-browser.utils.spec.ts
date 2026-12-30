import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withForwardedCookies } from '../../features/with-forwarded-cookies/with-forwarded-cookies.feature';
import { withServerOrigin } from '../../features/with-server-origin/with-server-origin.feature';

// The flags of the build read through getters
const flags = vi.hoisted(() => ({ server: false, dev: true }));
vi.mock('../build-flags/build-flags.utils', () => ({
  get SERVER() {
    return flags.server;
  },
  get DEV() {
    return flags.dev;
  }
}));

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  Object.assign(flags, { server: false, dev: true });
  vi.restoreAllMocks();
});

describe('the features of the server in the browser', () => {
  it('give nothing and warn in development, once each', () => {
    expect(withServerOrigin('http://10.0.3.17:8080')).toEqual({});
    expect(withForwardedCookies(['https://api.example.com'])).toEqual({});
    expect(vi.mocked(console.warn).mock.calls).toEqual(['withServerOrigin', 'withForwardedCookies'].map(feature => [
      `@xaendar/http: ${feature}() is called in the browser, which ignores it, while its JavaScript may show everyone the address it is given: give it to provideHttp() in the entry of the server alone (entry-server.ts)`
    ]));
  });

  it('say nothing in production, nor on the server, where they give their origins', () => {
    flags.dev = false;
    expect(withServerOrigin('http://10.0.3.17:8080')).toEqual({});
    Object.assign(flags, { server: true, dev: true });
    expect(withServerOrigin('http://10.0.3.17:8080')).toEqual({ origin: 'http://10.0.3.17:8080' });
    expect(withForwardedCookies(['https://api.example.com'])).toEqual({ cookieOrigins: ['https://api.example.com'] });
    expect(console.warn).not.toHaveBeenCalled();
  });
});
