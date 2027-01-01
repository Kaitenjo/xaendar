import type { ApiPackage } from '../api.data';
import { AUTH, BOOTSTRAP, CACHE, CART_SERVICE, ENTRY_SERVER, FORWARDED, PROBLEM, RETRY, SEARCH, SHARED, USER_CARD } from './http.snippets';

/**
 * The symbols of `@xaendar/http`.
 */
export const HTTP_API: ApiPackage = {
  name: '@xaendar/http',
  symbols: [
    {
      name: 'httpRequest',
      kind: 'function',
      signature: `function httpRequest<Value = unknown>(source: () => string | HttpRequest | undefined, options: HttpRequestOptions<Value> & { readonly defaultValue: NoInfer<Value> }): Resource<Value>;
function httpRequest<Value = unknown>(source: () => string | HttpRequest | undefined, options: HttpRequestOptions<Value>): Resource<Value | undefined>;`,
      members: [
        { name: 'source', group: 'parameters', signature: 'source: () => string | HttpRequest | undefined', snippets: [SEARCH] },
        { name: 'owner', group: 'options', signature: 'readonly owner: EffectOwner | null' },
        { name: 'defaultValue', group: 'options', signature: 'readonly defaultValue?: NoInfer<Value>' },
        { name: 'keepValue', group: 'options', signature: 'readonly keepValue?: boolean' },
        { name: 'parse', group: 'options', signature: 'readonly parse?: (response: Response) => Value | PromiseLike<Value>' },
        { name: 'transfer', group: 'options', signature: 'readonly transfer?: boolean' },
        { name: 'key', group: 'options', signature: 'readonly key?: string' },
        { name: 'stream', group: 'options', signature: 'readonly stream?: boolean' }
      ],
      usage: [
        { key: 'component', snippets: [USER_CARD, 'api/http/user-card.xd.component.html'] },
        { key: 'server' }
      ],
      guides: ['patterns/async-data', 'templates/await', 'tools/ssr/streaming']
    },
    {
      name: 'HttpClient',
      kind: 'class',
      signature: `class HttpClient {
  fetch(request: string | HttpRequest, signal?: AbortSignal): Promise<Response>;
  json<Value = unknown>(request: string | HttpRequest, signal?: AbortSignal): Promise<Value>;
  text(request: string | HttpRequest, signal?: AbortSignal): Promise<string>;
}`,
      members: [
        { name: 'fetch', group: 'methods', signature: 'fetch(request: string | HttpRequest, signal?: AbortSignal): Promise<Response>' },
        { name: 'json', group: 'methods', signature: 'json<Value = unknown>(request: string | HttpRequest, signal?: AbortSignal): Promise<Value>' },
        { name: 'text', group: 'methods', signature: 'text(request: string | HttpRequest, signal?: AbortSignal): Promise<string>' }
      ],
      usage: [
        { key: 'service', snippets: [CART_SERVICE] },
        { key: 'server' }
      ],
      guides: ['patterns/async-data']
    },
    {
      name: 'HttpError',
      kind: 'class',
      signature: `class HttpError extends Error {
  readonly status: number;
  readonly statusText: string;
  readonly url: string;
  readonly headers: Headers;
  readonly body: unknown;
  constructor(response: Response, body: unknown);
}`,
      members: [
        { name: 'status', group: 'properties', signature: 'readonly status: number' },
        { name: 'statusText', group: 'properties', signature: 'readonly statusText: string' },
        { name: 'url', group: 'properties', signature: 'readonly url: string' },
        { name: 'headers', group: 'properties', signature: 'readonly headers: Headers' },
        { name: 'body', group: 'properties', signature: 'readonly body: unknown', snippets: [PROBLEM] }
      ],
      guides: ['patterns/async-data']
    },
    {
      name: 'pathSegment',
      kind: 'function',
      signature: 'function pathSegment(value: string | number): string',
      members: [
        { name: 'value', group: 'parameters', signature: 'value: string | number' }
      ],
      guides: ['patterns/async-data', 'reference/security']
    },
    {
      name: 'provideHttp',
      kind: 'function',
      signature: 'function provideHttp(...features: readonly HttpFeature[]): readonly Provider[]',
      members: [
        { name: 'features', group: 'parameters', signature: '...features: readonly HttpFeature[]' }
      ],
      usage: [
        { key: 'startup', snippets: [BOOTSTRAP, ENTRY_SERVER] }
      ],
      guides: ['patterns/async-data', 'dependency-injection/initializers']
    },
    {
      name: 'withInterceptors',
      kind: 'function',
      signature: 'function withInterceptors(interceptors: readonly HttpInterceptor[]): HttpFeature',
      members: [
        { name: 'interceptors', group: 'parameters', signature: 'interceptors: readonly HttpInterceptor[]' }
      ],
      guides: ['patterns/async-data']
    },
    {
      name: 'withServerOrigin',
      kind: 'function',
      signature: 'function withServerOrigin(origin: string): HttpFeature',
      members: [
        { name: 'origin', group: 'parameters', signature: 'origin: string' }
      ],
      guides: ['patterns/async-data', 'tools/ssr/transfer-state']
    },
    {
      name: 'withForwardedCookies',
      kind: 'function',
      signature: 'function withForwardedCookies(origins: readonly string[]): HttpFeature',
      members: [
        { name: 'origins', group: 'parameters', signature: 'origins: readonly string[]' }
      ],
      guides: ['patterns/async-data', 'tools/ssr/transfer-state']
    },
    {
      name: 'withSharedRequests',
      kind: 'function',
      signature: 'function withSharedRequests(): HttpFeature',
      usage: [
        { key: 'startup', snippets: [SHARED] }
      ],
      guides: ['patterns/async-data']
    },
    {
      name: 'HttpRequest',
      kind: 'type',
      signature: `type HttpRequest = {
  readonly url: string;
  readonly method?: string;
  readonly params?: Readonly<Record<string, HttpQueryValue>>;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: HttpBody;
  readonly credentials?: RequestCredentials;
  readonly cache?: RequestCache;
  readonly keepalive?: boolean;
  readonly priority?: RequestPriority;
  readonly timeout?: number;
};`,
      members: [
        { name: 'url', group: 'properties', signature: 'readonly url: string' },
        { name: 'method', group: 'properties', signature: 'readonly method?: string' },
        { name: 'params', group: 'properties', signature: 'readonly params?: Readonly<Record<string, HttpQueryValue>>' },
        { name: 'headers', group: 'properties', signature: 'readonly headers?: Readonly<Record<string, string>>' },
        { name: 'body', group: 'properties', signature: 'readonly body?: HttpBody' },
        { name: 'credentials', group: 'properties', signature: 'readonly credentials?: RequestCredentials' },
        { name: 'cache', group: 'properties', signature: 'readonly cache?: RequestCache' },
        { name: 'keepalive', group: 'properties', signature: 'readonly keepalive?: boolean' },
        { name: 'priority', group: 'properties', signature: 'readonly priority?: RequestPriority' },
        { name: 'timeout', group: 'properties', signature: 'readonly timeout?: number' }
      ],
      guides: ['patterns/async-data']
    },
    {
      name: 'HttpBody',
      kind: 'type',
      signature: 'type HttpBody = BodyInit | Readonly<Record<string, unknown>> | readonly unknown[] | object & { readonly [Symbol.hasInstance]?: never; readonly [Symbol.iterator]?: never; readonly then?: never } | number | boolean;',
      guides: ['patterns/async-data']
    },
    {
      name: 'HttpQueryValue',
      kind: 'type',
      signature: 'type HttpQueryValue = string | number | boolean | null | undefined | readonly (string | number | boolean)[];',
      guides: ['patterns/async-data']
    },
    {
      name: 'HttpRequestOptions',
      kind: 'type',
      signature: `type HttpRequestOptions<Value> = {
  readonly owner: EffectOwner | null;
  readonly defaultValue?: NoInfer<Value>;
  readonly keepValue?: boolean;
  readonly parse?: (response: Response) => Value | PromiseLike<Value>;
  readonly transfer?: boolean;
  readonly key?: string;
  readonly stream?: boolean;
};`,
      guides: ['patterns/async-data']
    },
    {
      name: 'HttpInterceptor',
      kind: 'type',
      signature: 'type HttpInterceptor = (request: Request, next: HttpNext, context: HttpContext) => Promise<Response>;',
      usage: [
        { key: 'token', snippets: [AUTH] },
        { key: 'response', snippets: [RETRY] },
        { key: 'page', snippets: [FORWARDED] },
        { key: 'cache', snippets: [CACHE] }
      ],
      guides: ['patterns/async-data']
    },
    {
      name: 'HttpNext',
      kind: 'type',
      signature: 'type HttpNext = (request: Request) => Promise<Response>;',
      guides: ['patterns/async-data']
    },
    {
      name: 'HttpContext',
      kind: 'type',
      signature: `type HttpContext = {
  readonly inject: HttpInject;
  readonly credentialed: boolean;
  readonly pageRequest: Request | undefined;
};`,
      members: [
        { name: 'inject', group: 'properties', signature: 'readonly inject: HttpInject' },
        { name: 'credentialed', group: 'properties', signature: 'readonly credentialed: boolean' },
        { name: 'pageRequest', group: 'properties', signature: 'readonly pageRequest: Request | undefined' }
      ],
      guides: ['patterns/async-data']
    },
    {
      name: 'HttpInject',
      kind: 'type',
      signature: `type HttpInject = {
  <Value extends readonly unknown[]>(token: Token<Value>, options: { readonly merge: true; readonly optional?: boolean }): Value;
  <Value>(token: Token<Value>, options?: { readonly optional?: false; readonly merge?: false }): Value;
  <Value>(token: Token<Value>, options?: { readonly optional?: boolean; readonly merge?: false }): Value | undefined;
};`,
      guides: ['patterns/async-data']
    },
    {
      name: 'HttpFeature',
      kind: 'type',
      signature: `type HttpFeature = {
  readonly interceptors?: readonly HttpInterceptor[];
  readonly origin?: string;
  readonly cookieOrigins?: readonly string[];
  readonly share?: (keep: boolean) => SendShared;
};`,
      guides: ['patterns/async-data']
    }
  ]
};
