import { DIToken } from '@xaendar/di';
import type { HttpOptions } from '../types/http-options.type';
import { DEFAULT_OPTIONS } from '../utils/scope/scope.utils';

/**
 * The options of the `HttpClient`, which `provideHttp` gives to the root.
 */
export const HTTP_OPTIONS = /* @__PURE__ */ new DIToken<HttpOptions>('HttpOptions', { factory: () => DEFAULT_OPTIONS });
