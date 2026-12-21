import { DIToken } from '@xaendar/di';
import type { HttpOptions } from '../types/http-options.type';

/**
 * The options without `provideHttp`: no interceptor, the origins of `ssr.origin`.
 */
const DEFAULT_OPTIONS: HttpOptions = { interceptors: [], origin: undefined, cookieOrigins: [] };

/**
 * The options of the `HttpClient`, which `provideHttp` gives to the root.
 */
export const HTTP_OPTIONS = /* @__PURE__ */ new DIToken<HttpOptions>('HttpOptions', { factory: () => DEFAULT_OPTIONS });
