import { describe, expect, it } from 'vitest';
import { withForwardedCookies } from '../../features/with-forwarded-cookies/with-forwarded-cookies.feature';
import { withInterceptors } from '../../features/with-interceptors/with-interceptors.feature';
import { withServerOrigin } from '../../features/with-server-origin/with-server-origin.feature';
import { HTTP_OPTIONS } from '../../tokens/http-options.token';
import type { HttpInterceptor } from '../../types/http-interceptor.type';
import { provideHttp } from './provide-http.utils';

const first: HttpInterceptor = (request, next) => next(request);
const second: HttpInterceptor = (request, next) => next(request);

describe('provideHttp', () => {
  it('gives the options without interceptor nor origin when no feature gives them', () => {
    expect(provideHttp()).toEqual([{ token: HTTP_OPTIONS, value: { interceptors: [], origin: undefined, cookieOrigins: [] } }]);
  });

  it('merges the features: interceptors and cookie origins in their order, the origin of the last one giving one', () => {
    const [{ value }] = provideHttp(
      withInterceptors([first]),
      withServerOrigin('http://localhost:3000/api'),
      withForwardedCookies(['https://api.example.com/v1']),
      withInterceptors([second]),
      withServerOrigin('http://internal:8080'),
      withForwardedCookies(['https://auth.example.com'])
    );
    expect(value).toEqual({ interceptors: [first, second], origin: 'http://internal:8080', cookieOrigins: ['https://api.example.com', 'https://auth.example.com'] });
  });

  it('refuses an origin that is not an http: or https: URL', () => {
    expect(() => withServerOrigin('/api')).toThrow('withServerOrigin(): "/api" is not an http: or https: origin');
    expect(() => withForwardedCookies(['ftp://files'])).toThrow('withForwardedCookies(): "ftp://files" is not an http: or https: origin');
  });
});
