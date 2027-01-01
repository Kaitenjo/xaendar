import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { DIToken, disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { withForwardedCookies } from '../../features/with-forwarded-cookies/with-forwarded-cookies.feature';
import { withInterceptors } from '../../features/with-interceptors/with-interceptors.feature';
import { withServerOrigin } from '../../features/with-server-origin/with-server-origin.feature';
import { HTTP_SCOPE } from '../../tokens/http-scope.token';
import type { HttpFeature } from '../../types/http-feature.type';
import type { HttpInterceptor } from '../../types/http-interceptor.type';
import type { HttpRequest } from '../../types/http-request.type';
import type { HttpScope } from '../../types/http-scope.type';
import type { ServerPage } from '../../types/server-page.type';
import { provideHttp } from '../../utils/provide-http/provide-http.utils';
import { prepareRequest } from '../../utils/prepare-request/prepare-request.utils';
import { send } from '../../utils/send/send.utils';
import { HttpError } from '../http-error/http-error.model';
import { HttpClient } from './http-client.model';

// The flags of the build read through getters, so that a spec checks the browser, development and the origin of the site
const flags = vi.hoisted(() => ({ server: true, dev: false, origin: undefined as string | undefined }));
vi.mock('../../utils/build-flags/build-flags.utils', () => ({
  get SERVER() {
    return flags.server;
  },
  get DEV() {
    return flags.dev;
  },
  get SITE_ORIGIN() {
    return flags.origin;
  }
}));

const PAGE = Symbol.for('xaendar.page');
const DEV_SERVER = Symbol.for('xaendar.devServer');
const DISPOSED = Symbol.for('xaendar.disposed');

/**
 * A document as the root of `@xaendar/di` sees it: the one of the browser with its base, or the one of a page
 * `@xaendar/ssr` renders.
 */
type TestDocument = { readonly nodeType: 9, readonly parentNode: null, readonly baseURI?: string, readonly location?: { readonly origin: string } | null, readonly [PAGE]?: ServerPage };

const documents = new Map<HttpClient, Node>();
const fetched = new Array<Request>();
let answer: (request: Request) => Response | Promise<Response>;

/**
 * Gives the client of a document whose root holds the providers of the features given.
 */
async function clientOf(document: Omit<TestDocument, 'nodeType' | 'parentNode'>, ...features: HttpFeature[]): Promise<HttpClient> {
  const created = { nodeType: 9, parentNode: null, ...document } satisfies TestDocument as unknown as Node;
  resetRoot();
  await provideRoot([...provideHttp(...features)]);
  const client = inject(created, HttpClient);
  documents.set(client, created);
  return client;
}

/**
 * Gives what the last client created sends its requests with.
 */
function scopeOf(client: HttpClient): HttpScope {
  return inject(documents.get(client)!, HTTP_SCOPE);
}

/**
 * Ends the page of a client, disposing of the root of its document.
 */
function endPage(client: HttpClient): void {
  disposeProviders(documents.get(client)!);
}

/**
 * A page rendered on the server, answering a request with the given headers.
 */
function pageOf(options: { readonly base?: string, readonly cookie?: string, readonly language?: string, readonly signal?: AbortSignal, readonly url?: string } = {}): ServerPage {
  const headers = { ...(options.cookie && { cookie: options.cookie }), ...(options.language && { 'accept-language': options.language }) };
  return { base: options.base ?? '/', signal: options.signal, request: new Request(options.url ?? 'http://10.0.0.5:3000/shop/cart', { headers }) };
}

/**
 * Sends a request, then tells whether its value may be written into the page.
 */
async function transferableOf(client: HttpClient, request: string | HttpRequest): Promise<boolean | undefined> {
  return (await answerOf(client, request)).transferable?.();
}

/**
 * Sends a request, giving its response and what tells whether its value may be written into the page.
 */
function answerOf(client: HttpClient, request: string | HttpRequest): Promise<{ readonly response: Response, readonly transferable: (() => boolean) | undefined }> {
  return send(scopeOf(client), prepareRequest(request), undefined, (response, transferable) => ({ response, transferable }));
}

/**
 * Answers as `fetch` does a request aborted: before its response, or while its body comes when a status is given.
 */
function hang({ signal }: Request, status?: number): Response | Promise<Response> {
  if (status !== undefined) {
    return new Response(new ReadableStream({ start: controller => signal.addEventListener('abort', () => controller.error(new DOMException('Aborted', 'AbortError'))) }), { status });
  }

  return new Promise((_, reject) => signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))));
}

beforeEach(() => {
  answer = () => Response.json({ ok: true });
  vi.stubGlobal('fetch', vi.fn((request: Request) => {
    fetched.push(request);
    return Promise.resolve(answer(request));
  }));
});

afterEach(() => {
  for (const document of documents.values()) {
    (globalThis as unknown as Record<symbol, (node: object) => void>)[DISPOSED]?.(document);
  }

  documents.clear();
  resetRoot();
  vi.unstubAllGlobals();
  fetched.length = 0;
  Object.assign(flags, { server: true, dev: false, origin: undefined });
  delete (globalThis as Record<symbol, unknown>)[DEV_SERVER];
});

describe('HttpClient in the browser', () => {
  it('is created once per document by the root, without provideHttp', async () => {
    const document = { nodeType: 9, parentNode: null, baseURI: 'https://shop.example/' } as unknown as Node;
    const client = inject(document, HttpClient);
    documents.set(client, document);
    expect(inject(document, HttpClient)).toBe(client);
  });

  it('has a type a declaration can name, its methods alone', () => {
    expectTypeOf(HttpClient).toEqualTypeOf<new () => HttpClient>();
    expectTypeOf<keyof HttpClient>().toEqualTypeOf<'fetch' | 'json' | 'text'>();
  });

  it('resolves a relative URL against the base of the page and sends the request as described', async () => {
    const client = await clientOf({ baseURI: 'https://shop.example/app/' });
    const response = await client.fetch({ url: 'api/cart', method: 'post', params: { at: 1 }, headers: { 'X-Id': '7' }, body: { id: 3 }, credentials: 'include' });
    expect(await response.json()).toEqual({ ok: true });
    const [request] = fetched;
    expect(request.url).toBe('https://shop.example/app/api/cart?at=1');
    expect(request.method).toBe('POST');
    expect(request.credentials).toBe('include');
    expect(Object.fromEntries(request.headers)).toEqual({ 'content-type': 'application/json', 'x-id': '7' });
    expect(await request.text()).toBe('{"id":3}');
  });

  it('gives the response whatever its status, and reads JSON or text, rejecting a status out of 200-299', async () => {
    const client = await clientOf({ baseURI: 'https://shop.example/' });
    answer = request => request.url.endsWith('/missing') ? new Response('no', { status: 404 }) : new Response(request.url.endsWith('/empty') ? null : '{"id":1}');
    expect((await client.fetch('missing')).status).toBe(404);
    expect(await client.json('item')).toEqual({ id: 1 });
    expect(await client.json('empty')).toBeUndefined();
    expect(await client.text('item')).toBe('{"id":1}');
    await expect(client.json('missing')).rejects.toBeInstanceOf(HttpError);
    await expect(client.text('missing')).rejects.toMatchObject({ status: 404, body: 'no' });
  });

  it('asks for JSON where it reads it, unless the request says what it accepts', async () => {
    const seen = new Array<string | null>();
    const client = await clientOf({ baseURI: 'https://shop.example/' }, withInterceptors([(request, next) => {
      seen.push(request.headers.get('accept'));
      return next(request);
    }]));
    await client.json('a');
    await client.json({ url: 'a', headers: { 'X-Id': '7', ACCEPT: 'application/vnd.api+json' } });
    await client.text('a');
    await client.fetch('a');
    expect(seen).toEqual(['application/json', 'application/vnd.api+json', null, null]);
    expect(fetched.map(request => request.headers.get('accept'))).toEqual(seen);
    expect(fetched[1].headers.get('x-id')).toBe('7');
  });

  it('gives fetch the cache, the keepalive and the priority, past an interceptor copying the request', async () => {
    const client = await clientOf({ baseURI: 'https://shop.example/' }, withInterceptors([(request, next) => next(new Request(request, { headers: { 'X-Id': '7' } }))]));
    await client.fetch({ url: 'a', cache: 'no-store', keepalive: true, priority: 'low' });
    expect(fetched[0].cache).toBe('no-store');
    expect(vi.mocked(fetch).mock.calls[0][1]).toMatchObject({ keepalive: true, priority: 'low' });
  });

  it('rejects the promise for a request that cannot be sent, as for any other failure', async () => {
    const client = await clientOf({ baseURI: 'https://shop.example/' });
    const finished = vi.fn();
    for (const send of ['fetch', 'json', 'text'] as const) {
      await expect(client[send]({ url: 'a', method: 'POST', body: { total: 10n } }).finally(finished)).rejects.toThrow('BigInt');
    }

    await expect(client.fetch('https://')).rejects.toThrow(TypeError);
    expect(finished).toHaveBeenCalledTimes(3);
    expect(fetched).toEqual([]);
  });

  it('waits for the answer of a request whose timeout is longer than a timer, Infinity included', async () => {
    const client = await clientOf({ baseURI: 'https://shop.example/' });
    answer = () => new Promise(resolve => setTimeout(() => resolve(Response.json({ ok: true })), 20));
    expect(await Promise.all([Infinity, 2 ** 32].map(timeout => client.json({ url: 'a', timeout })))).toEqual([{ ok: true }, { ok: true }]);
  });

  it('fails with a TimeoutError once the timeout of a request ends, before the response, while the body comes, or an error\'s', async () => {
    const copied: HttpInterceptor = (request, next) => next(new Request(request, { headers: { 'X-Id': '7' } }));
    const twice: HttpInterceptor = (request, next) => next(request.clone()).catch(() => next(request));
    for (const features of [[], [withInterceptors([copied])], [withInterceptors([twice])]]) {
      const client = await clientOf({ baseURI: 'https://shop.example/' }, ...features);
      for (const status of [undefined, 200, 500]) {
        answer = request => hang(request, status);
        await expect(client.json({ url: 'api/slow?q=secret#top', timeout: 5 })).rejects.toMatchObject({ name: 'TimeoutError', message: 'No answer from api/slow in 5 ms' });
      }
    }

    expect(fetched.every(({ signal }) => signal.aborted)).toBe(true);
  });

  it('ends at its timeout a request whose interceptor never hears of the abort, whose late answer nobody reads', async () => {
    const late = Promise.withResolvers<Response>();
    const client = await clientOf({ baseURI: 'https://shop.example/' }, withInterceptors([() => late.promise]));
    await expect(client.text({ url: 'a', timeout: 5 })).rejects.toThrow('No answer from a in 5 ms');
    const response = new Response('late');
    late.resolve(response);
    await new Promise(resolve => setTimeout(resolve));
    expect(response.bodyUsed).toBe(false);
  });

  it('leaves the signal of the caller its own error, and no timer once answered', async () => {
    vi.useFakeTimers();
    try {
      const client = await clientOf({ baseURI: 'https://shop.example/' });
      expect(await client.json({ url: 'a', timeout: 1000 })).toEqual({ ok: true });
      expect(vi.getTimerCount()).toBe(0);
      answer = request => hang(request);
      const left = new AbortController();
      const request = client.json({ url: 'a', timeout: 1000 }, left.signal);
      setTimeout(() => left.abort(), 10);
      await Promise.all([expect(request).rejects.toThrow(new DOMException('Aborted', 'AbortError')), vi.advanceTimersByTimeAsync(10)]);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('ends the timeout of fetch with its response, whose body goes on', async () => {
    let end!: () => void;
    answer = () => new Response(new ReadableStream({ start: controller => {
      end = () => {
        controller.enqueue(new TextEncoder().encode('later'));
        controller.close();
      };
    } }));
    const client = await clientOf({ baseURI: 'https://shop.example/' });
    const response = await client.fetch({ url: 'events', timeout: 5 });
    await new Promise(resolve => setTimeout(resolve, 15));
    expect(fetched[0].signal.aborted).toBe(false);
    end();
    expect(await response.text()).toBe('later');
  });

  it('rejects the next of an interceptor with what the one after it throws, async or not', async () => {
    const finished = vi.fn();
    const count: HttpInterceptor = (request, next) => next(request).finally(finished);
    const failing: HttpInterceptor = () => {
      throw new Error('no session');
    };
    const reused: HttpInterceptor = async (request, next) => {
      await next(request);
      return next(request);
    };
    await expect((await clientOf({ baseURI: 'https://shop.example/' }, withInterceptors([count, failing]))).fetch('a')).rejects.toThrow('no session');
    expect(finished).toHaveBeenCalledTimes(1);
    answer = async request => new Response(await request.text());
    const twice = await clientOf({ [PAGE]: pageOf() }, withServerOrigin('https://shop.example'), withInterceptors([count, reused, count]));
    await expect(twice.fetch({ url: 'a', method: 'POST', body: 'text' })).rejects.toThrow(TypeError);
    expect(finished).toHaveBeenCalledTimes(4);
  });

  it('aborts with the signal given', async () => {
    const client = await clientOf({ baseURI: 'https://shop.example/' });
    const controller = new AbortController();
    void client.fetch('a', controller.signal);
    controller.abort();
    expect(fetched[0].signal.aborted).toBe(true);
  });

  it('gives fetch a signal following the one given and the ones the interceptors give their copies', async () => {
    const limit = new AbortController();
    const limited: HttpInterceptor = (request, next) => next(new Request(request, { signal: limit.signal }));
    const copied: HttpInterceptor = (request, next) => next(new Request(request, { headers: { a: 'b' } }));
    const client = await clientOf({ baseURI: 'https://shop.example/' }, withInterceptors([limited, copied]));
    const given = new AbortController();
    await client.fetch('a', given.signal);
    await client.fetch('b');
    const [first, second] = vi.mocked(fetch).mock.calls.map(([, init]) => init!.signal!);
    expect([first.aborted, second.aborted]).toEqual([false, false]);
    given.abort('left');
    expect([first.reason, second.aborted]).toEqual(['left', false]);
    limit.abort('late');
    expect([first.reason, second.reason]).toEqual(['left', 'late']);
  });

  it('sends the referrer and the policy an interceptor gives the request', async () => {
    const hidden: HttpInterceptor = (request, next) => next(new Request(request, { referrer: '', referrerPolicy: 'no-referrer' }));
    await (await clientOf({ baseURI: 'https://shop.example/' }, withInterceptors([hidden]))).fetch('a');
    // As fetch does with what it is called with
    const { referrer, referrerPolicy } = new Request(...vi.mocked(fetch).mock.calls[0]);
    expect([referrer, referrerPolicy]).toEqual(['', 'no-referrer']);
  });

  it.each([['the response in the browser', false], ['the signal given to fetch on the server', true]])('holds the requests the interceptors copied, which pass the abort on, as long as %s', async (_, server) => {
    setFlagsFromString('--expose-gc');
    const collect: () => void = runInNewContext('gc');
    flags.server = server;
    const copies = new Array<WeakRef<Request>>();
    const copied: HttpInterceptor = (request, next) => {
      const copy = new Request(request, { headers: { a: 'b' } });
      copies.push(new WeakRef(copy));
      return next(copy);
    };
    const holding = new Set<object>();
    // N.B. Not the mock of the other specs, which holds what it is called with
    vi.stubGlobal('fetch', async (_request: Request, init: RequestInit) => {
      const response = new Response('{}');
      holding.add(server ? init.signal! : response);
      return response;
    });
    const client = await clientOf(server ? { [PAGE]: pageOf() } : { baseURI: 'https://shop.example/' }, withServerOrigin('http://internal:8080'), withInterceptors([copied, copied]));
    // The signal of an application, which must not hold what it may abort
    const long = new AbortController();
    await client.fetch('a', long.signal);
    const alive = async (): Promise<number> => {
      await new Promise(resolve => setTimeout(resolve, 5));
      collect();
      return copies.filter(copy => copy.deref()).length;
    };
    expect(await alive()).toBe(2);
    holding.clear();
    await vi.waitFor(async () => expect(await alive()).toBe(0));
    expect(long.signal.aborted).toBe(false);
  });

  it('sends each request through the interceptors, the first one called first, which inject from the root', async () => {
    const TOKEN = new DIToken<string>('TOKEN', { factory: () => 'secret' });
    const calls = new Array<string>();
    const auth: HttpInterceptor = (request, next, { inject: read }) => {
      calls.push('auth');
      const headers = new Headers(request.headers);
      headers.set('authorization', `Bearer ${read(TOKEN)}`);
      return next(new Request(request, { headers }));
    };
    const log: HttpInterceptor = async (request, next) => {
      calls.push(`log ${request.headers.get('authorization')}`);
      const response = await next(request);
      calls.push(`log ${response.status}`);
      return response;
    };
    const cached: HttpInterceptor = (request, next) => request.url.endsWith('/cached') ? Promise.resolve(new Response('"cached"')) : next(request);
    const client = await clientOf({ baseURI: 'https://shop.example/' }, withInterceptors([auth, log]), withInterceptors([cached]));
    expect(await client.json('cached')).toBe('cached');
    expect(fetched).toEqual([]);
    expect(calls).toEqual(['auth', 'log Bearer secret', 'log 200']);
    await client.fetch('live');
    expect(fetched[0].headers.get('authorization')).toBe('Bearer secret');
  });

  it('makes an effect sending a request depend on what it reads, not on what the interceptors read', async () => {
    loadSignals();
    const token = new Signal.State('one');
    const order = new Signal.State(1);
    const client = await clientOf({ baseURI: 'https://shop.example/' }, withInterceptors([(request, next) => {
      request.headers.set('authorization', token.get());
      return next(request);
    }]));
    const sent = new Array<Promise<Response>>();
    const saving = new Signal.Computed(() => void sent.push(client.fetch({ url: 'orders', method: 'POST', body: { id: order.get() } })));
    saving.get();
    await sent[0];
    token.set('two');
    saving.get();
    expect(sent).toHaveLength(1);

    order.set(2);
    saving.get();
    await sent[1];
    expect(fetched.map(request => request.headers.get('authorization'))).toEqual(['one', 'two']);
  });

  it('tells the interceptors whether the request goes with credentials, as each receives it', async () => {
    const seen = new Array<[string, boolean]>();
    const look: HttpInterceptor = (request, next, { credentialed }) => {
      seen.push([request.url, credentialed]);
      return next(request);
    };
    const omit: HttpInterceptor = (request, next) => next(new Request(request, { credentials: 'omit' }));
    const base = 'https://shop.example';
    const client = await clientOf({ baseURI: `${base}/`, location: { origin: base } }, withInterceptors([look]));
    for (const request of ['me', { url: 'me', credentials: 'omit' }, 'https://api.example/a', { url: 'https://api.example/a', credentials: 'include' }, { url: 'https://api.example/a', headers: { Authorization: 'x' } }] as const) {
      await client.fetch(request);
    }

    expect(seen.map(([, credentialed]) => credentialed)).toEqual([true, false, false, true, true]);
    seen.length = 0;
    // A document of no window has no location
    await (await clientOf({ baseURI: `${base}/`, location: null }, withInterceptors([look, omit, look]))).fetch({ url: 'me', headers: { Cookie: 'a=1' }, credentials: 'include' });
    expect(seen.map(([, credentialed]) => credentialed)).toEqual([true, true]);
    seen.length = 0;
    await (await clientOf({ baseURI: `${base}/`, location: { origin: base } }, withInterceptors([look, omit, look]))).fetch('me');
    expect(seen.map(([, credentialed]) => credentialed)).toEqual([true, false]);
  });

  it('gives the interceptors the request of the page, none in the browser nor for a page without one', async () => {
    const given = new Array<Request | undefined>();
    const interceptor = withInterceptors([(request, next, { pageRequest }) => {
      given.push(pageRequest);
      const address = pageRequest?.headers.get('x-forwarded-for');
      return next(address ? new Request(request, { headers: { 'X-Forwarded-For': address } }) : request);
    }]);
    const request = new Request('http://10.0.0.5/cart', { headers: { 'X-Forwarded-For': '203.0.113.7' } });
    await (await clientOf({ [PAGE]: { base: '/', signal: undefined, request } }, interceptor)).json('https://api.example.com/a');
    await (await clientOf({ [PAGE]: { base: '/', signal: undefined, url: '/cart' } }, interceptor)).json('https://api.example.com/a');
    await (await clientOf({ baseURI: 'https://shop.example/' }, interceptor)).json('a');
    flags.server = false;
    await (await clientOf({ baseURI: 'https://shop.example/', [PAGE]: { base: '/', signal: undefined, request } }, interceptor)).json('a');
    expect(given).toEqual([request, undefined, undefined, undefined]);
    expect(fetched[0].headers.get('x-forwarded-for')).toBe('203.0.113.7');
  });

  it('keeps from the caches what an interceptor passes on of the credentials of the visitor, as the cookies it forwards', async () => {
    const pass = withInterceptors([(request, next, { pageRequest }) => {
      const headers = new Headers(request.headers);
      for (const name of ['authorization', 'cookie']) {
        const value = pageRequest?.headers.get(name);
        if (value) {
          headers.set(name, value);
        }
      }

      return next(new Request(request, { headers }));
    }]);
    const visitor = (): ServerPage => ({ base: '/', signal: undefined, request: new Request('http://10.0.0.5/cart', { headers: { Authorization: 'Basic YTpi', Cookie: 'session=abc' } }) });
    const given = (): (string | null)[] => ['authorization', 'cookie'].map(name => fetched.at(-1)!.headers.get(name));
    // Asked for by a guard, before the route lets a cache have the page
    const page = visitor();
    await (await clientOf({ [PAGE]: page }, pass)).fetch('https://api.example/me');
    expect(given()).toEqual(['Basic YTpi', 'session=abc']);
    page.headers = { 'cache-control': 'public' };
    page.beforeSend!();
    expect(page.headers).toEqual({ 'cache-control': 'no-store' });

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    flags.dev = true;
    const shared: ServerPage = { ...visitor(), headers: { 'cache-control': 'public' } };
    const client = await clientOf({ [PAGE]: shared }, pass);
    expect(await transferableOf(client, 'https://api.example/me')).toBe(false);
    expect(given()).toEqual([null, null]);
    expect(shared.beforeSend).toBeUndefined();
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('https://api.example/me is requested without the authorization and the cookie of the visitor, since the Cache-Control of /cart'));
    warn.mockRestore();
  });

  it('tells nothing of the transfer and ignores a page, in the bundle of the browser', async () => {
    flags.server = false;
    const client = await clientOf({ baseURI: 'https://shop.example/', [PAGE]: pageOf({ cookie: 'session=1' }) }, withServerOrigin('http://internal:8080'));
    const { response, transferable } = await answerOf(client, { url: 'api', headers: { authorization: 'x' } });
    expect(response.ok).toBe(true);
    expect(transferable).toBeUndefined();
    expect(fetched[0].url).toBe('https://shop.example/api');
    expect(await client.json('api')).toEqual({ ok: true });
    expect(() => endPage(client)).not.toThrow();
  });
});

describe('HttpClient on the server', () => {
  it('resolves a relative URL against the origin given and the base of the page, and passes an absolute one', async () => {
    const client = await clientOf({ [PAGE]: pageOf({ base: '/shop/' }) }, withServerOrigin('http://internal:8080'));
    await client.fetch('api/cart');
    await client.fetch('/health');
    await client.fetch('//cdn.example/a.json');
    await client.fetch('https://other.example/data');
    expect(fetched.map(request => request.url)).toEqual(['http://internal:8080/shop/api/cart', 'http://internal:8080/health', 'http://cdn.example/a.json', 'https://other.example/data']);
  });

  it('reads a URL as the browser does on the page, a scheme without slashes being a path of a site with that scheme', async () => {
    flags.origin = 'https://shop.example';
    const urls = ['https:evil.example/feed', 'https:/evil.example/feed', ' HTTPS:evil.example/feed', 'http:evil.example/feed', '//evil.example/feed', '/\\evil.example/feed', '/.//evil.example/feed', '//shop.example/feed', '?q=1#a', 'https:?q=1', 'https:', 'https://evil.example/feed', 'data:,a'];
    const base = 'https://shop.example/app/';
    for (const origin of ['https://shop.example', 'http://internal:8080']) {
      const client = await clientOf({ [PAGE]: pageOf({ base: '/app/' }) }, withServerOrigin(origin));
      for (const url of urls) {
        await client.fetch(url);
        const { origin: site, href, pathname, search, hash } = new URL(url, base);
        // An absolute URL is requested as it is written
        expect(fetched.at(-1)!.url, url).toBe(site === 'https://shop.example' ? `${origin}${pathname}${search}${hash}` : href);
      }
    }
  });

  it('never leaves the site for a scheme without slashes when it does not know the one of the site', async () => {
    const client = await clientOf({ [PAGE]: pageOf({ base: '/app/' }) }, withServerOrigin('http://internal:8080'));
    await client.fetch('https:evil.example/feed');
    await client.fetch('http:/evil.example/feed');
    await client.fetch('//cdn.example/a.json');
    expect(fetched.map(request => request.url)).toEqual(['http://internal:8080/app/evil.example/feed', 'http://internal:8080/evil.example/feed', 'http://cdn.example/a.json']);
    const without = await clientOf({ [PAGE]: pageOf() });
    await expect(without.fetch('https:evil.example/feed')).rejects.toThrow('the relative URL "https:evil.example/feed"');
    await expect(without.fetch('//cdn.example/a.json')).rejects.toThrow('the relative URL');
    await expect(without.fetch('http://')).rejects.toThrow(TypeError);
  });

  it('resolves against ssr.origin, never the origin of the request out of development', async () => {
    flags.origin = 'https://shop.example';
    const client = await clientOf({ [PAGE]: pageOf() });
    await client.fetch('api');
    expect(fetched[0].url).toBe('https://shop.example/api');
  });

  it('refuses a relative URL out of development without an origin of the site, the request naming its own', async () => {
    const client = await clientOf({ [PAGE]: pageOf() });
    await expect(client.fetch('api')).rejects.toThrow('@xaendar/http: the server resolves the relative URL "api" against the origin of the site, which the project does not give: set "ssr.origin" in xaendar.json, or give provideHttp(withServerOrigin(\'https://…\'))');
    expect(fetched).toEqual([]);
    await client.fetch('https://api.example/a');
    expect(fetched).toHaveLength(1);
  });

  it('resolves against ssr.origin in a build for development the development server does not render', async () => {
    flags.dev = true;
    flags.origin = 'https://shop.example';
    const client = await clientOf({ [PAGE]: pageOf({ url: 'http://internal-admin:8080/', cookie: 'session=abc' }) });
    await client.fetch('api');
    expect(fetched[0].url).toBe('https://shop.example/api');
    expect(fetched[0].headers.get('cookie')).toBe('session=abc');
    await client.fetch('http://internal-admin:8080/api');
    expect(fetched[1].headers.has('cookie')).toBe(false);
  });

  it('resolves against the address of the development server, never the one the request names, with the cookies of the page', async () => {
    flags.dev = true;
    flags.origin = 'https://shop.example';
    (globalThis as Record<symbol, unknown>)[DEV_SERVER] = 'http://localhost:4200';
    const client = await clientOf({ [PAGE]: pageOf({ url: 'http://10.0.0.9:8080/shop/', base: '/shop/', cookie: 'a=1' }) });
    await client.fetch('api');
    expect(fetched[0].url).toBe('http://localhost:4200/shop/api');
    expect(fetched[0].headers.get('cookie')).toBe('a=1');
    const without = await clientOf({ [PAGE]: { base: '/', signal: undefined } });
    await without.fetch('api');
    expect(fetched[1].url).toBe('http://localhost:4200/api');
    const given = await clientOf({ [PAGE]: pageOf() }, withServerOrigin('http://localhost:3000'));
    await given.fetch('api');
    expect(fetched[2].url).toBe('http://localhost:3000/api');
  });

  it('takes the origin the request of the development server names as the one the browser loads the page from', async () => {
    flags.dev = true;
    (globalThis as Record<symbol, unknown>)[DEV_SERVER] = 'http://localhost:4200';
    const client = await clientOf({ [PAGE]: pageOf({ url: 'http://192.168.1.7:4200/', cookie: 'a=1' }) });
    await client.fetch('http://192.168.1.7:4200/api');
    expect(fetched[0].headers.get('cookie')).toBe('a=1');
  });

  it('resolves against ssr.origin on a development server that does not know its address', async () => {
    flags.dev = true;
    flags.origin = 'https://shop.example';
    (globalThis as Record<symbol, unknown>)[DEV_SERVER] = true;
    const client = await clientOf({ [PAGE]: pageOf({ url: 'http://10.0.0.9:8080/' }) });
    await client.fetch('api');
    expect(fetched[0].url).toBe('https://shop.example/api');
  });

  it('marks the requests to the site, and to any origin when it does not know the one of the site, for the server of the pages', async () => {
    flags.origin = 'https://shop.example';
    const client = await clientOf({ [PAGE]: pageOf() }, withServerOrigin('http://internal:8080'), withForwardedCookies(['https://api.example']));
    for (const url of ['api', 'https://shop.example/api', 'https://api.example/a', 'https://other.example/a']) {
      await client.fetch(url);
    }

    flags.origin = undefined;
    await (await clientOf({ [PAGE]: pageOf() })).fetch('https://shop.example/api');
    expect(fetched.map(request => request.headers.get('x-xaendar-page'))).toEqual(['1', '1', null, null, '1']);
    flags.server = false;
    await (await clientOf({ baseURI: 'https://shop.example/' })).fetch('api');
    expect(fetched.at(-1)!.headers.has('x-xaendar-page')).toBe(false);
  });

  it('forwards the cookies of the request of the page to the origin of the site and to the ones given only', async () => {
    const client = await clientOf({ [PAGE]: pageOf({ cookie: 'session=abc' }) }, withServerOrigin('http://internal:8080'), withForwardedCookies(['https://api.shop.example']));
    await client.fetch('api/me');
    await client.fetch('http://internal:8080/other');
    await client.fetch({ url: 'https://api.shop.example/orders', credentials: 'include' });
    await client.fetch({ url: 'https://evil.example/steal', credentials: 'include' });
    await client.fetch({ url: 'api/public', credentials: 'omit' });
    await client.fetch({ url: 'api/as', headers: { Cookie: 'session=other' } });
    expect(fetched.map(request => request.headers.get('cookie'))).toEqual(['session=abc', 'session=abc', 'session=abc', null, null, 'session=other']);
  });

  it('forwards to an origin given only with credentials include, as the browser sends its cookies there', async () => {
    const client = await clientOf({ [PAGE]: pageOf({ cookie: 'session=abc' }) }, withServerOrigin('http://internal:8080'), withForwardedCookies(['https://api.shop.example']));
    await client.fetch('https://api.shop.example/orders');
    await client.fetch({ url: 'https://api.shop.example/orders', credentials: 'same-origin' });
    await client.fetch({ url: 'https://api.shop.example/orders', credentials: 'include' });
    await client.fetch({ url: 'api/me', credentials: 'include' });
    expect(fetched.map(request => request.headers.get('cookie'))).toEqual([null, null, 'session=abc', 'session=abc']);
  });

  it('sends a body that is a stream, through an interceptor and with the cookie', async () => {
    const client = await clientOf({ [PAGE]: pageOf({ cookie: 'session=abc' }) }, withServerOrigin('http://internal:8080'), withInterceptors([(request, next) => next(new Request(request, { headers: { 'x-trace': '1' } }))]));
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('chunk'));
        controller.close();
      }
    });
    await client.fetch({ url: 'api/upload', method: 'POST', body });
    expect([fetched[0].headers.get('cookie'), fetched[0].headers.get('x-trace'), await fetched[0].text()]).toEqual(['session=abc', '1', 'chunk']);
  });

  it('keeps the cookies of the visitor back from the requests of a page a shared cache may keep, telling it in development', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const shared: ServerPage = { ...pageOf({ cookie: 'session=abc' }), headers: { 'cache-control': 'public, s-maxage=600' } };
    const features = [withServerOrigin('http://internal:8080'), withForwardedCookies(['https://api.example'])];
    const client = await clientOf({ [PAGE]: shared }, ...features);
    expect(await transferableOf(client, 'api/me')).toBe(false);
    expect(await transferableOf(client, { url: 'https://api.example/me', credentials: 'include' })).toBe(false);
    // The same for everyone: nothing to load again
    expect(await transferableOf(client, { url: 'api/article', credentials: 'omit' })).toBe(true);
    expect(fetched.map(request => request.headers.has('cookie'))).toEqual([false, false, false]);
    expect(warn).not.toHaveBeenCalled();
    flags.dev = true;
    await client.fetch('api/me');
    await client.fetch({ url: 'api/article', credentials: 'omit' });
    expect(warn.mock.calls).toEqual([[expect.stringMatching(/^@xaendar\/http: http:\/\/internal:8080\/api\/me is requested without the cookies of the visitor, since the Cache-Control of \/shop\/cart lets a cache/)]]);
    const own = await clientOf({ [PAGE]: { ...shared, headers: { 'cache-control': 'private' } } }, ...features);
    await own.fetch('api/me');
    expect(fetched.at(-1)!.headers.get('cookie')).toBe('session=abc');
    expect(warn).toHaveBeenCalledTimes(1);
    // Without a request, no Cache-Control is to change: the page is of no visitor
    const unasked = await clientOf({ [PAGE]: { base: '/', signal: undefined, url: '/', headers: { 'set-cookie': 'basket=1' } } }, ...features);
    expect((await unasked.fetch('api/me')).status).toBe(200);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('keeps from the caches a page whose guard asked for what is of the visitor before its route let them have it', async () => {
    const page = pageOf({ cookie: 'session=abc' });
    const client = await clientOf({ [PAGE]: page }, withServerOrigin('http://internal:8080'));
    await client.fetch({ url: 'api/rates', credentials: 'omit' });
    await client.fetch({ url: 'api/rates', headers: { Authorization: 'Bearer key', Cookie: 'service=1' } });
    expect(page.beforeSend).toBeUndefined();
    await client.fetch('api/me');
    page.headers = { 'cache-control': 'public, s-maxage=600' };
    // No longer shared: what its components ask for is of the visitor too, and joins the page
    expect(await transferableOf(client, 'api/orders')).toBe(true);
    expect(fetched.at(-1)!.headers.get('cookie')).toBe('session=abc');
    page.beforeSend!();
    expect(page.headers).toEqual({ 'cache-control': 'no-store' });
    // A guest whose answer sets no cookie is anyone
    const guest = pageOf();
    await (await clientOf({ [PAGE]: guest }, withServerOrigin('http://internal:8080'))).fetch('api/me');
    expect(guest.beforeSend).toBeUndefined();
  });

  it('keeps from the caches a page whose guard got an answer in the language of the visitor', async () => {
    const page = pageOf({ language: 'it' });
    const client = await clientOf({ [PAGE]: page }, withServerOrigin('http://internal:8080'));
    await client.fetch('api/rates');
    answer = () => new Response('{}', { headers: { Vary: 'Origin, Accept-Language' } });
    await client.fetch({ url: 'api/greeting', headers: { 'Accept-Language': 'en' } });
    // A crawler names no language: the answer is the one of anyone
    const crawler = pageOf();
    await (await clientOf({ [PAGE]: crawler }, withServerOrigin('http://internal:8080'))).fetch('api/greeting');
    expect([page.beforeSend, crawler.beforeSend]).toEqual([undefined, undefined]);

    flags.dev = true;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const again = await clientOf({ [PAGE]: page }, withServerOrigin('http://internal:8080'));
    await again.fetch({ url: 'api/greeting', credentials: 'omit' });
    page.headers = { 'cache-control': 'public' };
    page.beforeSend!();
    expect(page.headers).toEqual({ 'cache-control': 'no-store' });
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('requested http://internal:8080/api/greeting for its visitor, whose answer a cache would give to others. Give the request an Accept-Language header of its own, or send it from a component'));
    warn.mockRestore();
  });

  it('gives the page the cookies the site sets, and the requests that follow', async () => {
    const page = pageOf({ cookie: 'refresh=1; theme=dark' });
    flags.origin = 'https://shop.example.com';
    const client = await clientOf({ [PAGE]: page }, withServerOrigin('http://internal:8080'), withForwardedCookies(['https://api.example.com']));
    answer = request => new Response('{}', { headers: { 'Set-Cookie': new URL(request.url).host === 'api.example.com' ? 'refresh=3; Path=/; Domain=example.com' : 'refresh=2; HttpOnly' } });
    expect(await transferableOf(client, 'api/me')).toBe(true);
    expect(page.headers).toEqual({ 'set-cookie': ['refresh=2; HttpOnly; Path=/api'] });
    await client.fetch({ url: 'https://api.example.com/api/me', credentials: 'include' });
    expect(page.headers).toEqual({ 'set-cookie': ['refresh=2; HttpOnly; Path=/api', 'refresh=3; Path=/; Domain=example.com'] });
    answer = () => new Response('{}');
    await client.fetch('orders');
    expect(fetched.map(request => request.headers.get('cookie'))).toEqual(['refresh=1; theme=dark', 'theme=dark; refresh=2', 'theme=dark; refresh=3']);
  });

  it('gives the page no cookie the browser would not keep, nor one answering credentials of the request itself', async () => {
    flags.origin = 'https://shop.example';
    const page = pageOf();
    const client = await clientOf({ [PAGE]: page });
    answer = () => new Response('{}', { headers: { 'Set-Cookie': 'basket=1' } });
    expect(await transferableOf(client, { url: 'api/basket', credentials: 'omit' })).toBe(true);
    expect(await transferableOf(client, 'https://other.example/basket')).toBe(true);
    expect(await transferableOf(client, { url: 'https://other.example/basket', credentials: 'include' })).toBe(false);
    expect(await transferableOf(client, { url: 'api/basket', headers: { Authorization: 'Bearer key' } })).toBe(false);
    expect(await transferableOf(client, { url: 'api/basket', headers: { Cookie: 'service=1' } })).toBe(false);
    // A redirect to another site, whose cookies are its own
    answer = () => Object.defineProperty(new Response('{}', { headers: { 'Set-Cookie': 'basket=1' } }), 'url', { value: 'https://other.example/basket' });
    expect(await transferableOf(client, 'api/basket')).toBe(false);
    expect(page.headers).toBeUndefined();
  });

  it('leaves to the browser the value of an answer setting cookies the page cannot give', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    flags.dev = true;
    flags.origin = 'https://shop.example';
    answer = () => new Response('{}', { headers: { 'Set-Cookie': 'basket=1' } });
    const prerendered: ServerPage = { base: '/', signal: undefined };
    expect(await transferableOf(await clientOf({ [PAGE]: prerendered }), 'api/basket')).toBe(false);
    const shared: ServerPage = { ...pageOf(), headers: { 'cache-control': 'public' } };
    expect(await transferableOf(await clientOf({ [PAGE]: shared }), 'api/basket')).toBe(false);
    expect(shared.headers).toEqual({ 'cache-control': 'public' });
    expect(warn).not.toHaveBeenCalled();
    const sent: ServerPage = { ...pageOf(), sent: true };
    expect(await transferableOf(await clientOf({ [PAGE]: sent }), 'api/basket')).toBe(false);
    expect(warn.mock.calls).toEqual([['@xaendar/http: the cookies https://shop.example/api/basket sets do not reach the browser, since the page was sent before the answer: remove stream: true from the httpRequest() waiting for it']]);
    flags.dev = false;
    expect(await transferableOf(await clientOf({ [PAGE]: sent }), 'api/basket')).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('tells the interceptors the cookies of the visitor the client adds after them, so that a cache in a module mixes no user', async () => {
    flags.origin = 'https://shop.example';
    const kept = new Map<string, Response>();
    const cache: HttpInterceptor = async (request, next, { credentialed }) => {
      if (credentialed) {
        return next(request);
      }

      const answered = kept.get(request.url) ?? await next(request);
      kept.set(request.url, answered.clone());
      return answered;
    };
    answer = request => Response.json(request.headers.get('cookie'));
    const ask = async (page: ServerPage, request: string | HttpRequest = 'api/me'): Promise<unknown> => (await clientOf({ [PAGE]: page }, withInterceptors([cache]), withForwardedCookies(['https://api.example']))).json(request);
    expect(await ask(pageOf({ cookie: 'user=ada' }))).toBe('user=ada');
    expect(await ask(pageOf())).toBeNull();
    expect(await ask(pageOf({ cookie: 'user=bob' }))).toBe('user=bob');
    expect(await ask(pageOf())).toBeNull();
    expect(fetched).toHaveLength(3);
    await ask(pageOf({ cookie: 'user=ada' }), { url: 'https://api.example/me', credentials: 'include' });
    // A page a cache shares goes without the cookie, unless a guard makes it the one of its visitor meanwhile
    await ask({ ...pageOf({ cookie: 'user=ada' }), headers: { 'Cache-Control': 'public' } });
    expect(kept.size).toBe(1);
    await ask(pageOf({ cookie: 'user=ada' }), { url: 'api/products', credentials: 'omit' });
    expect(kept.size).toBe(2);
  });

  it('decides the cookie on the request reaching fetch, after the interceptors, which never see it', async () => {
    const seen: (string | null)[] = [];
    const moved: HttpInterceptor = (request, next) => {
      seen.push(request.headers.get('cookie'));
      const url = request.url.replace('http://internal:8080/', 'https://partner.example/');
      return next(url === request.url ? request : new Request(url, request));
    };
    const client = await clientOf({ [PAGE]: pageOf({ cookie: 'session=abc' }) }, withServerOrigin('http://internal:8080'), withForwardedCookies(['https://api.shop.example']), withInterceptors([moved]));
    await client.fetch('api/me');
    await client.fetch('https://partner.example/a');
    expect(fetched.map(request => [request.url, request.headers.get('cookie')])).toEqual([['https://partner.example/api/me', null], ['https://partner.example/a', null]]);
    const inward: HttpInterceptor = (request, next) => next(new Request(request.url.replace('https://cdn.example/', 'https://api.shop.example/'), request));
    const proxied = await clientOf({ [PAGE]: pageOf({ cookie: 'session=abc' }) }, withServerOrigin('http://internal:8080'), withForwardedCookies(['https://api.shop.example']), withInterceptors([inward]));
    await proxied.fetch({ url: 'https://cdn.example/orders', credentials: 'include' });
    expect(fetched[2].headers.get('cookie')).toBe('session=abc');
    expect(seen).toEqual([null, null]);
  });

  it('forwards the languages of the visitor to the origins of the site, unless the request gives one, with the cookies or without', async () => {
    const client = await clientOf({ [PAGE]: pageOf({ language: 'it-IT,it;q=0.9' }) }, withServerOrigin('http://internal:8080'), withForwardedCookies(['https://api.shop.example']));
    await client.fetch('api/greeting');
    await client.fetch({ url: 'api/greeting', credentials: 'omit' });
    await client.fetch('https://api.shop.example/greeting');
    await client.fetch({ url: 'api/greeting', headers: { 'Accept-Language': 'fr' } });
    await client.fetch('https://partner.example/greeting');
    const signed = await clientOf({ [PAGE]: pageOf({ cookie: 'session=abc', language: 'it' }) }, withServerOrigin('http://internal:8080'));
    await signed.fetch('api/greeting');
    expect(fetched.map(request => request.headers.get('accept-language'))).toEqual(['it-IT,it;q=0.9', 'it-IT,it;q=0.9', 'it-IT,it;q=0.9', 'fr', null, 'it']);
    expect(fetched.map(request => request.headers.get('cookie'))).toEqual([null, null, null, null, null, 'session=abc']);
    // A page a cache gives to others is not in the language of its first visitor
    const shared = await clientOf({ [PAGE]: { ...pageOf({ language: 'it' }), headers: { 'cache-control': 'public' } } }, withServerOrigin('http://internal:8080'));
    answer = () => new Response('{}', { headers: { Vary: 'Accept-Language' } });
    expect(await transferableOf(shared, 'api/greeting')).toBe(false);
    expect(fetched.at(-1)!.headers.has('accept-language')).toBe(false);
  });

  it('tells that an answer depending on the language is not transferable when the server did not send the one of the visitor', async () => {
    answer = () => new Response('{}', { headers: { Vary: 'Accept-Language' } });
    const client = await clientOf({ [PAGE]: pageOf({ language: 'it' }) }, withServerOrigin('http://internal:8080'));
    expect(await transferableOf(client, 'api/greeting')).toBe(true);
    expect(await transferableOf(client, 'https://partner.example/greeting')).toBe(false);
    expect(await transferableOf(client, { url: 'https://partner.example/greeting', headers: { 'Accept-Language': 'fr' } })).toBe(true);
    // The browser of a visitor telling none tells none to the API either
    const silent = await clientOf({ [PAGE]: pageOf() }, withServerOrigin('http://internal:8080'));
    expect(await transferableOf(silent, 'api/greeting')).toBe(true);
    expect(fetched.at(-1)!.headers.get('accept-language')).toBeNull();
  });

  it('forwards nothing for a request without cookies, nor for a page without request', async () => {
    const client = await clientOf({ [PAGE]: pageOf() }, withServerOrigin('http://internal:8080'));
    await client.fetch('api');
    const prerendered = await clientOf({ [PAGE]: { base: '/', signal: undefined } }, withServerOrigin('http://internal:8080'));
    await prerendered.fetch('api');
    expect(fetched.map(request => request.headers.has('cookie'))).toEqual([false, false]);
  });

  it('tells that the value of a request with credentials of its own is not transferable, the one with the cookies of the page is', async () => {
    const authorize: HttpInterceptor = (request, next) => request.url.endsWith('/token') ? next(new Request(request, { headers: { authorization: 'Bearer t' } })) : next(request);
    const client = await clientOf({ [PAGE]: pageOf({ cookie: 'session=abc' }) }, withServerOrigin('http://internal:8080'), withInterceptors([authorize]));
    expect(await transferableOf(client, 'api')).toBe(true);
    expect(fetched[0].headers.get('cookie')).toBe('session=abc');
    expect(await transferableOf(client, { url: 'api', credentials: 'omit' })).toBe(true);
    expect(await transferableOf(client, { url: 'token', credentials: 'omit' })).toBe(false);
    expect(await transferableOf(client, { url: 'api/as', headers: { Cookie: 'session=other' } })).toBe(false);
  });

  it('tells it by every request an interceptor sends, whichever is the last', async () => {
    const log: HttpInterceptor = async (request, next) => {
      const response = await next(request);
      await next(new Request('https://log.example/hit', { method: 'POST', credentials: 'omit' }));
      return response;
    };
    const client = await clientOf({ [PAGE]: pageOf({ cookie: 'session=abc' }) }, withServerOrigin('http://internal:8080'), withInterceptors([log]));
    expect(await transferableOf(client, 'api')).toBe(true);
    expect(await transferableOf(client, { url: 'api', headers: { Authorization: 'Bearer t' } })).toBe(false);
    expect(await transferableOf(client, { url: 'https://api.example/me', credentials: 'include' })).toBe(false);
    const shared = await clientOf({ [PAGE]: { ...pageOf({ cookie: 'session=abc' }), headers: { 'cache-control': 'public' } } }, withServerOrigin('http://internal:8080'), withInterceptors([log]));
    expect(await transferableOf(shared, 'api')).toBe(false);
    expect(fetched.map(({ url, headers }) => `${new URL(url).host} ${headers.get('cookie')}`).slice(0, 2)).toEqual(['internal:8080 session=abc', 'log.example null']);
  });

  it('tells it by the request an interceptor answers itself, as the interceptor receives it', async () => {
    const kept = new Map<string, Response>();
    const authorize: HttpInterceptor = (request, next) => next(request.url.endsWith('/token') ? new Request(request, { headers: { authorization: 'Bearer t' } }) : request);
    const cache: HttpInterceptor = async (request, next) => {
      const response = kept.get(request.url) ?? await next(request);
      kept.set(request.url, response.clone());
      return response;
    };
    const twice = async (page: ServerPage, request: string | HttpRequest = 'api/me'): Promise<unknown[]> => {
      kept.clear();
      fetched.length = 0;
      const client = await clientOf({ [PAGE]: page }, withServerOrigin('http://internal:8080'), withInterceptors([authorize, cache]));
      const told = [await transferableOf(client, request), await transferableOf(client, request)];
      expect(fetched).toHaveLength(1);
      return told;
    };
    const visitor = pageOf({ cookie: 'session=abc', language: 'it' });
    const shared: ServerPage = { ...visitor, headers: { 'cache-control': 'public' } };
    expect(await twice(visitor)).toEqual([true, true]);
    expect(await twice(shared)).toEqual([false, false]);
    expect(await twice(shared, { url: 'api/article', credentials: 'omit' })).toEqual([true, true]);
    expect(await twice(visitor, { url: 'https://api.example/me', credentials: 'include' })).toEqual([false, false]);
    expect(await twice(visitor, { url: 'token', credentials: 'omit' })).toEqual([false, false]);
    const prerendered: ServerPage = { base: '/', signal: undefined, url: '/' };
    expect(await twice(prerendered)).toEqual([true, true]);
    for (const [name, value] of [['Vary', 'Cookie'], ['Vary', 'Accept-Language'], ['Set-Cookie', 'basket=1']]) {
      answer = () => new Response('{}', { headers: { [name]: value } });
      expect(await twice(prerendered)).toEqual([false, false]);
    }
  });

  it('tells it by the page, once rendered, by the answer and by whether the browser sends its cookies there', async () => {
    const headers: Record<string, string> = {};
    answer = () => new Response('{}', { headers: { Vary: 'Cookie' } });
    const client = await clientOf({ [PAGE]: { ...pageOf(), headers } }, withServerOrigin('http://internal:8080'), withInterceptors([(request, next) => request.url.endsWith('/kept') ? Promise.resolve(new Response()) : next(request)]));
    const { transferable } = await answerOf(client, 'api');
    expect(transferable?.()).toBe(true);
    headers['cache-control'] = 'max-age=60';
    expect(transferable?.()).toBe(false);
    // An answer an interceptor gives by itself
    expect(await transferableOf(client, 'kept')).toBe(true);
    flags.origin = 'https://shop.example';
    const prerendered = await clientOf({ [PAGE]: { base: '/', signal: undefined } });
    expect(await transferableOf(prerendered, 'api/me')).toBe(false);
    expect(await transferableOf(prerendered, { url: 'api/me', credentials: 'omit' })).toBe(true);
    expect(await transferableOf(prerendered, 'https://api.example/me')).toBe(true);
  });

  it('tells that the value of a request the browser may send cookies the server could not is not transferable', async () => {
    flags.origin = 'https://shop.example';
    const client = await clientOf({ [PAGE]: pageOf({ cookie: 'session=abc' }) }, withServerOrigin('http://internal:8080'));
    // The cookies another origin holds in the browser
    expect(await transferableOf(client, { url: 'https://api.example/cart', credentials: 'include' })).toBe(false);
    expect(await transferableOf(client, 'https://api.example/cart')).toBe(true);
    // The public origin of the site, which withServerOrigin replaces: the browser sends it the cookie, the server too
    expect(await transferableOf(client, 'https://shop.example/api/me')).toBe(true);
    expect(fetched[2].headers.get('cookie')).toBe('session=abc');
    const guest = await clientOf({ [PAGE]: pageOf() }, withServerOrigin('http://internal:8080'));
    expect(await transferableOf(guest, { url: 'https://api.example/cart', credentials: 'include' })).toBe(false);
    expect(await transferableOf(guest, 'api/me')).toBe(true);
  });

  it('counts among them a request of a page with a cookie to an origin it cannot tell from the site', async () => {
    const client = await clientOf({ [PAGE]: pageOf({ cookie: 'session=abc' }) });
    expect(await transferableOf(client, 'https://shop.example/api/me')).toBe(false);
    expect(await transferableOf(client, { url: 'https://shop.example/api/me', credentials: 'omit' })).toBe(true);
    expect(fetched.map(request => request.headers.has('cookie'))).toEqual([false, false]);
    const guest = await clientOf({ [PAGE]: pageOf() });
    expect(await transferableOf(guest, 'https://shop.example/api/me')).toBe(true);
    // withServerOrigin alone names where the server reaches its API, not the origin the browser loads the page from
    const internal = await clientOf({ [PAGE]: pageOf({ cookie: 'session=abc' }) }, withServerOrigin('http://internal:8080'));
    expect(await transferableOf(internal, 'https://shop.example/api/me')).toBe(false);
    expect(await transferableOf(internal, 'api/me')).toBe(true);
  });

  it('aborts the requests with the page, the signal given, and once its root is disposed of', async () => {
    const page = new AbortController();
    const client = await clientOf({ [PAGE]: pageOf({ signal: page.signal }) }, withServerOrigin('http://internal:8080'));
    const given = new AbortController();
    await client.fetch('a', given.signal);
    await client.fetch('b');
    given.abort();
    expect(fetched.map(request => request.signal.aborted)).toEqual([true, false]);
    page.abort();
    expect(fetched[1].signal.aborted).toBe(true);
    const alone = await clientOf({ [PAGE]: pageOf() }, withServerOrigin('http://internal:8080'));
    await alone.fetch('c');
    endPage(alone);
    expect(fetched[2].signal.aborted).toBe(true);
  });

  it('never settles the requests the end of the page aborts, whose rejection nobody handles would stop the server', async () => {
    answer = request => new Promise((_, reject) => {
      request.signal.addEventListener('abort', () => reject(request.signal.reason));
    });
    const page = new AbortController();
    const settled = vi.fn();
    for (const [signal, end] of [[page.signal, () => page.abort()], [undefined, endPage]] as const) {
      const client = await clientOf({ [PAGE]: pageOf({ signal }) }, withServerOrigin('http://internal:8080'));
      for (const request of [client.fetch('a'), client.json('b'), client.text('c')]) {
        request.then(settled, settled);
      }

      await vi.waitFor(() => expect(fetched.splice(0)).toHaveLength(3));
      end(client);
      await new Promise(resolve => setTimeout(resolve, 5));
    }

    expect(settled).not.toHaveBeenCalled();
  });

  it('never settles the reading of a body the end of the page aborts, nor of a clone, and rejects any other', async () => {
    // An answer whose body never ends, as the ones of fetch rejecting its reading once the request is aborted
    answer = request => new Response(new ReadableStream({
      start(controller) {
        request.signal.addEventListener('abort', () => controller.error(request.signal.reason));
      }
    }));
    const page = new AbortController();
    const client = await clientOf({ [PAGE]: pageOf({ signal: page.signal }) }, withServerOrigin('http://internal:8080'));
    const settled = vi.fn();
    const given = new AbortController();
    const own = (await client.fetch('own', given.signal)).text();
    given.abort(new Error('left'));
    await expect(own).rejects.toThrow('left');
    for (const name of ['arrayBuffer', 'blob', 'bytes', 'formData', 'json', 'text'] as const) {
      const response = await client.fetch(name);
      if (name === 'formData') {
        response.headers.set('content-type', 'application/x-www-form-urlencoded');
      }

      const clone = response.clone();
      response[name]().then(settled, settled);
      clone[name]().then(settled, settled);
    }

    page.abort();
    await new Promise(resolve => setTimeout(resolve, 5));
    expect(settled).not.toHaveBeenCalled();
  });

  it('never settles the reading of a stream by hand the end of the page aborts, and rejects any other', async () => {
    answer = ({ signal }) => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue('first');
        signal.addEventListener('abort', () => controller.error(signal.reason));
      }
    }));
    const page = new AbortController();
    const client = await clientOf({ [PAGE]: pageOf({ signal: page.signal }) }, withServerOrigin('http://internal:8080'));
    const given = new AbortController();
    const own = (await client.fetch('own', given.signal)).body!.getReader();
    expect(await own.read()).toEqual({ done: false, value: 'first' });
    given.abort(new Error('left'));
    await expect(own.read()).rejects.toThrow('left');
    const settled = vi.fn();
    const response = await client.fetch('a');
    for (const { body } of [response.clone(), response]) {
      const reader = body!.getReader();
      expect(await reader.read()).toEqual({ done: false, value: 'first' });
      reader.read().then(settled, settled);
      reader.closed.then(settled, settled);
    }

    page.abort();
    await new Promise(resolve => setTimeout(resolve, 5));
    expect(settled).not.toHaveBeenCalled();
  });

  it('gives the body of a response as a stream read, cancelled or left to the other methods, none without a body', async () => {
    answer = request => new Response(request.url.endsWith('none') ? null : 'text');
    const client = await clientOf({ [PAGE]: pageOf() }, withServerOrigin('http://internal:8080'));
    expect((await client.fetch('none')).body).toBeNull();
    const read = await client.fetch('a');
    expect(read.body).toBe(read.body);
    expect(await new Response(read.body).text()).toBe('text');
    expect(read.bodyUsed).toBe(true);
    const left = await client.fetch('a');
    expect([left.body?.locked, await left.text()]).toEqual([false, 'text']);
    const cancelled = await client.fetch('a');
    await cancelled.body!.cancel();
    expect(cancelled.bodyUsed).toBe(true);
    const started = (await client.fetch('a')).body!.getReader();
    await started.read();
    await started.cancel();
    await expect(started.read()).resolves.toEqual({ done: true, value: undefined });
  });

  it('leaves out of a response the reading method the version of Node has not', async () => {
    answer = () => Object.defineProperty(new Response('a'), 'bytes', { value: undefined });
    const client = await clientOf({ [PAGE]: pageOf() }, withServerOrigin('http://internal:8080'));
    const response = await client.fetch('a');
    expect(response.bytes).toBeUndefined();
    await expect(response.text()).resolves.toBe('a');
  });

  it('gives the body of a response of fetch, and its status', async () => {
    answer = () => new Response('{"id":1}', { status: 201 });
    const client = await clientOf({ [PAGE]: pageOf() }, withServerOrigin('http://internal:8080'));
    const response = await client.fetch('a');
    expect(response).toBeInstanceOf(Response);
    expect(response.status).toBe(201);
    await expect(response.clone().text()).resolves.toBe('{"id":1}');
    await expect(response.json()).resolves.toEqual({ id: 1 });
    await expect(response.text()).rejects.toThrow(TypeError);
  });

  it('rejects the request its own signal aborts, or the server refuses, while the page goes on', async () => {
    answer = request => new Promise((_, reject) => {
      request.signal.addEventListener('abort', () => reject(request.signal.reason));
    });
    const client = await clientOf({ [PAGE]: pageOf() }, withServerOrigin('http://internal:8080'));
    await expect(client.json('a', AbortSignal.timeout(1))).rejects.toThrow('timeout');
    const alone = await clientOf({ }, withServerOrigin('http://internal:8080'));
    answer = () => new Response('', { status: 500 });
    await expect(alone.text('https://api.example/a')).rejects.toMatchObject({ status: 500 });
  });
});
