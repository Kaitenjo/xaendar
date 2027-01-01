import { inject, provideRoot, resetRoot } from '@xaendar/di';
import type { EffectOwner, ResourceLoader, ResourceOptions } from '@xaendar/reactivity';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { HttpClient } from '../../models/http-client/http-client.model';
import { HttpError } from '../../models/http-error/http-error.model';
import type { ServerPage } from '../../types/server-page.type';
import { httpRequest } from './http-request.utils';

/**
 * What httpRequest() gives resource(): its options, and the params its loader received, so that a spec reads the key of
 * the transfer state for the request loaded.
 */
type Created = { readonly options: ResourceOptions<unknown, unknown>, readonly loaded: unknown[] };

const created = vi.hoisted(() => new Array<Created>());
vi.mock('@xaendar/reactivity', async importOriginal => {
  const signals = await importOriginal<typeof import('@xaendar/reactivity')>();
  return { ...signals, resource: (params: () => unknown, loader: ResourceLoader<unknown, unknown>, options: ResourceOptions<unknown, unknown>) => {
    const record: Created = { options, loaded: [] };
    created.push(record);
    return signals.resource(params, context => {
      record.loaded.push(context.params);
      return loader(context);
    }, options);
  } };
});

// The flags of the build read through getters
const flags = vi.hoisted(() => ({ server: true, hydration: true, dev: false }));
vi.mock('../build-flags/build-flags.utils', () => ({
  get SERVER() {
    return flags.server;
  },
  get HYDRATION() {
    return flags.hydration;
  },
  get DEV() {
    return flags.dev;
  },
  SITE_ORIGIN: 'https://shop.example'
}));

const PAGE = Symbol.for('xaendar.page');
const DISPOSED = Symbol.for('xaendar.disposed');

/**
 * A document of the browser, or of a page rendered on the server.
 */
type TestDocument = { readonly nodeType: 9, readonly parentNode: null, readonly baseURI: string, readonly [PAGE]?: ServerPage };

const documents = new Array<TestDocument>();
const fetched = new Array<Request>();
const disposers = new Array<() => void>();
let answer: (request: Request) => Response | Promise<Response>;
let signals: typeof import('@xaendar/reactivity');

/**
 * Creates a document.
 */
function documentOf(page?: ServerPage): TestDocument {
  const document: TestDocument = { nodeType: 9, parentNode: null, baseURI: 'https://shop.example/', ...(page ? { [PAGE]: page } : {}) };
  documents.push(document);
  return document;
}

/**
 * An owner running its effects at once, as a component connected: a node of the document given, or a directive holding
 * its element.
 */
function ownerOf(document: TestDocument, kind: 'component' | 'directive' = 'component'): EffectOwner {
  const effect: EffectOwner['effect'] = (fn, options) => {
    const dispose = signals.effect(fn, options);
    disposers.push(dispose);
    return dispose;
  };
  const element = { nodeType: 1, parentNode: document, ownerDocument: document };
  return kind === 'component' ? Object.assign(element, { effect }) : { element, effect } as EffectOwner;
}

/**
 * Waits until the loads started settle.
 */
async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    await new Promise(resolve => setTimeout(resolve));
  }
}

/**
 * The key a resource gives the transfer state for the last request it loaded.
 */
function keyOf(index: number): string | undefined {
  const { options: { key }, loaded } = created[index];
  return (key as ((params: unknown) => string | undefined) | undefined)?.(loaded.at(-1));
}

beforeAll(async () => {
  loadSignals();
  signals = await import('@xaendar/reactivity');
});

beforeEach(() => {
  answer = request => Response.json({ url: request.url });
  vi.stubGlobal('fetch', vi.fn((request: Request) => {
    fetched.push(request);
    return Promise.resolve(answer(request));
  }));
});

afterEach(() => {
  for (const dispose of disposers.splice(0)) {
    dispose();
  }

  for (const document of documents.splice(0)) {
    (globalThis as unknown as Record<symbol, (node: object) => void>)[DISPOSED]?.(document);
  }

  resetRoot();
  vi.unstubAllGlobals();
  fetched.length = 0;
  created.length = 0;
  Object.assign(flags, { server: true, hydration: true, dev: false });
});

describe('httpRequest', () => {
  it('loads the JSON of the request of a component through the client of its document', async () => {
    const document = documentOf();
    const id = signals.signal(1);
    const user = httpRequest<{ url: string }>(() => `api/users/${id()}`, { owner: ownerOf(document) });
    expect(user.status()).toBe('loading');
    await settle();
    expect(user()).toEqual({ url: 'https://shop.example/api/users/1' });
    expect(fetched[0].signal.aborted).toBe(false);
    id.set(2);
    await settle();
    expect(user()).toEqual({ url: 'https://shop.example/api/users/2' });
    expect(fetched).toHaveLength(2);
  });

  it('keeps its value while another request loads with `keepValue`', async () => {
    const document = documentOf();
    const page = signals.signal(1);
    const rows = httpRequest<{ url: string }>(() => `api/rows/${page()}`, { owner: ownerOf(document), keepValue: true });
    await settle();
    page.set(2);
    await Promise.resolve();
    expect([rows.status(), rows()]).toEqual(['reloading', { url: 'https://shop.example/api/rows/1' }]);
    await settle();
    expect([rows.status(), rows()]).toEqual(['resolved', { url: 'https://shop.example/api/rows/2' }]);
  });

  it('uses the element of a directive, and the document of the browser without owner', async () => {
    const document = documentOf();
    const viaDirective = httpRequest(() => 'a', { owner: ownerOf(document, 'directive') });
    vi.stubGlobal('document', documentOf());
    const standalone = httpRequest(() => 'b', { owner: null, defaultValue: null });
    disposers.push(() => standalone[Symbol.dispose]());
    expect(standalone()).toBeNull();
    await settle();
    expect([viaDirective(), standalone()]).toEqual([{ url: 'https://shop.example/a' }, { url: 'https://shop.example/b' }]);
    expect(inject(document as unknown as Node, HttpClient)).not.toBe(inject(globalThis.document, HttpClient));
  });

  it('sends its requests by itself where the root has another client in place of HttpClient', async () => {
    const client: HttpClient = { fetch: vi.fn(), json: vi.fn(), text: vi.fn() };
    await provideRoot([{ token: HttpClient, value: client }]);
    const user = httpRequest(() => 'api/me', { owner: ownerOf(documentOf()) });
    await settle();
    expect(user()).toEqual({ url: 'https://shop.example/api/me' });
    expect(client.fetch).not.toHaveBeenCalled();
  });

  it('loads nothing for undefined, nor again for an equal request', async () => {
    const query = signals.signal<string | undefined>(undefined);
    const results = httpRequest(() => query() === undefined ? undefined : { url: 'search', params: { q: query() } }, { owner: ownerOf(documentOf()) });
    await settle();
    expect(results.status()).toBe('idle');
    query.set('a');
    await settle();
    query.set('a');
    await settle();
    expect(fetched.map(request => request.url)).toEqual(['https://shop.example/search?q=a']);
  });

  it('gives an HttpError for a status out of 200-299, and reads the response with parse', async () => {
    answer = request => request.url.endsWith('/missing') ? Response.json({ title: 'No such note' }, { status: 404 }) : new Response('plain text');
    const document = documentOf();
    const missing = httpRequest(() => 'missing', { owner: ownerOf(document) });
    const text = httpRequest(() => 'notes', { owner: ownerOf(document), parse: response => response.text() });
    const parsedMissing = httpRequest(() => 'missing', { owner: ownerOf(document), parse: response => response.text() });
    expectTypeOf(text()).toEqualTypeOf<string | undefined>();
    expectTypeOf(() => httpRequest<number[]>(() => 'n', { owner: null, defaultValue: [] })()).returns.toEqualTypeOf<number[]>();
    expectTypeOf(missing()).toEqualTypeOf<unknown>();
    // @ts-expect-error the options hold the owner
    expect(() => httpRequest(() => undefined)).toThrow(TypeError);
    // @ts-expect-error `{}` forgets the owner
    expect(httpRequest(() => undefined, {})()).toBeUndefined();
    await settle();
    expect(missing.error()).toBeInstanceOf(HttpError);
    expect(missing.error()).toMatchObject({ status: 404, body: { title: 'No such note' } });
    expect(text()).toBe('plain text');
    expect(parsedMissing.error()).toMatchObject({ status: 404, body: { title: 'No such note' } });
  });

  it('asks for the JSON it reads, for nothing with parse, in a header no key holds', async () => {
    const owner = ownerOf(documentOf());
    httpRequest(() => 'a', { owner });
    httpRequest(() => 'a', { owner, parse: response => response.text() });
    await settle();
    expect(fetched.map(({ headers }) => headers.get('accept'))).toEqual(['application/json', null]);
    expect(keyOf(0)).toBe('http:GET a');
  });

  it('goes past the HTTP cache for a reload() alone, unless the request says how to use it', async () => {
    const owner = ownerOf(documentOf());
    const page = signals.signal(1);
    answer = () => new Response('down', { status: 503 });
    const rows = httpRequest(() => `rows/${page()}`, { owner, keepValue: true });
    await settle();
    rows.reload();
    await settle();
    answer = () => Response.json([]);
    rows.reload();
    await settle();
    page.set(2);
    await settle();
    rows.reload();
    rows.reload();
    await settle();
    expect(fetched.map(({ cache }) => cache)).toEqual(['default', 'no-cache', 'no-cache', 'default', 'no-cache', 'no-cache']);
    fetched.length = 0;
    const kept = httpRequest(() => ({ url: 'a', cache: 'force-cache' }), { owner });
    await settle();
    kept.reload();
    await settle();
    expect(fetched.map(({ cache }) => cache)).toEqual(['force-cache', 'force-cache']);
  });

  it('fails at the timeout of its request on the server, which writes no value into the page and logs it', async () => {
    const report = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    answer = () => new Response(new ReadableStream(), { status: 200 });
    const page: ServerPage = { base: '/', signal: undefined, request: new Request('http://10.0.0.5/users') };
    const slow = httpRequest(() => ({ url: 'api/slow', timeout: 5 }), { owner: ownerOf(documentOf(page)) });
    await vi.waitFor(() => expect(slow.status()).toBe('error'));
    expect(slow.error()).toMatchObject({ name: 'TimeoutError' });
    expect(keyOf(0)).toBeUndefined();
    expect(report.mock.calls).toEqual([['%s', '@xaendar/http: GET api/slow failed while the server rendered /users:', slow.error()]]);
    report.mockRestore();
  });

  it('gives the default value for an empty body, undefined without one, and keeps a null of the API', async () => {
    answer = request => request.url.endsWith('/none') ? new Response(null, { status: 204 }) : new Response(request.url.endsWith('/empty') ? '' : 'null');
    const owner = ownerOf(documentOf());
    const items = ['none', 'empty', 'null'].map(url => httpRequest<number[] | null>(() => url, { owner, defaultValue: [1] }));
    const without = httpRequest(() => 'none', { owner });
    await settle();
    expect(items.map(item => [item.status(), item()])).toEqual([['resolved', [1]], ['resolved', [1]], ['resolved', null]]);
    expect([without.status(), without()]).toEqual(['resolved', undefined]);
  });

  it('aborts the request it no longer needs', async () => {
    let resolve!: (response: Response) => void;
    answer = () => new Promise(settled => {
      resolve = settled;
    });
    const page = signals.signal(1);
    httpRequest(() => ({ url: 'items', params: { page: page() } }), { owner: ownerOf(documentOf()) });
    await settle();
    page.set(2);
    await settle();
    expect(fetched.map(request => request.signal.aborted)).toEqual([true, false]);
    resolve(Response.json([]));
  });

  it('transfers the value of a request, keyed by its method and URL, and by a digest of its body', async () => {
    const owner = ownerOf(documentOf());
    const bodies = [undefined, { query: 'secret' }, { query: 'other' }, 'query { rows }'];
    httpRequest(() => ({ url: 'api/items', params: { page: 2 } }), { owner });
    bodies.forEach(body => httpRequest(() => ({ url: 'graphql', method: 'post', body }), { owner }));
    httpRequest(() => ({ url: 'graphql', method: 'POST', body: bodies[1] }), { owner, transfer: false });
    await settle();
    const keys = created.map((_, index) => keyOf(index));
    expect(keys).toEqual(['http:GET api/items?page=2', 'http:POST graphql', ...Array.from({ length: 3 }, () => expect.stringMatching(/^http:POST graphql #[0-9a-z]+$/)), undefined]);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.join()).not.toContain('secret');
    flags.server = false;
    httpRequest(() => ({ url: 'graphql', method: 'POST', body: { query: 'secret' } }), { owner: ownerOf(documentOf()) });
    await settle();
    expect(keyOf(6)).toBe(keys[2]);
  });

  it('transfers the value of no POST with an Authorization of its own, unless asked, nor of a body it cannot compare, telling who asks in development', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const owner = ownerOf(documentOf({ base: '/', signal: undefined, request: new Request('http://10.0.0.5/') }));
    const headers = { Authorization: 'Bearer of-the-server' };
    httpRequest(() => ({ url: 'graphql', method: 'POST', body: {}, headers }), { owner });
    httpRequest(() => ({ url: 'graphql', method: 'POST', body: {}, headers }), { owner, transfer: true });
    httpRequest(() => ({ url: 'upload', method: 'POST', body: new FormData() }), { owner });
    httpRequest(() => ({ url: 'upload', method: 'POST', body: new FormData() }), { owner, transfer: true });
    await settle();
    expect(created.map((_, index) => keyOf(index))).toEqual([undefined, expect.stringMatching(/^http:POST graphql #/), undefined, undefined]);
    expect(warn).not.toHaveBeenCalled();
    flags.dev = true;
    expect([keyOf(2), keyOf(3)]).toEqual([undefined, undefined]);
    expect(warn.mock.calls).toEqual([['@xaendar/http: the value of POST upload is not written into the page, and the browser loads it again: only a request whose body is text or JSON can be told from the others']]);
    warn.mockRestore();
  });

  it('names no value in an application that does not render on the server', () => {
    flags.hydration = false;
    const owner = ownerOf(documentOf());
    httpRequest(() => 'a', { owner });
    httpRequest(() => 'a', { owner, transfer: true });
    expect(created.map(({ options }) => options.key)).toEqual([undefined, undefined]);
  });

  it('tells the resource whether its value may follow the page', async () => {
    const document = documentOf();
    httpRequest(() => 'a', { owner: ownerOf(document), stream: true });
    httpRequest(() => 'a', { owner: ownerOf(document) });
    await settle();
    expect(created.map(({ options }) => options.stream)).toEqual([true, undefined]);
  });

  it('transfers nothing with parse unless asked, nor when told not to', async () => {
    const document = documentOf();
    httpRequest(() => 'a', { owner: ownerOf(document), parse: response => response.text() });
    httpRequest(() => 'a', { owner: ownerOf(document), parse: response => response.text(), transfer: true });
    httpRequest(() => 'a', { owner: ownerOf(document), transfer: false });
    await settle();
    expect(created.map(({ options }) => options.key === undefined)).toEqual([true, false, true]);
    expect(keyOf(1)).toBe('http:GET a parsed');
  });

  it('keys a value read with parse apart from the JSON of the same request, and from another one by its key', async () => {
    const owner = ownerOf(documentOf());
    const parse = (response: Response): Promise<string> => response.text();
    httpRequest(() => 'a', { owner });
    httpRequest(() => 'a', { owner, parse, transfer: true });
    httpRequest(() => 'a', { owner, parse, key: 'count' });
    httpRequest(() => ({ url: 'a', headers: { 'x-page': '1' } }), { owner, parse, key: 'names' });
    httpRequest(() => 'a', { owner, parse, key: 'names', transfer: false });
    await settle();
    expect(created.map((_, index) => keyOf(index))).toEqual(['http:GET a', 'http:GET a parsed', 'http:GET a count', expect.stringMatching(/^http:GET a #[0-9a-z]+ names$/), undefined]);
  });

  it('transfers the value of a request carrying the cookies of the page, which its visitor alone receives', async () => {
    const headers: Record<string, string> = {};
    const page: ServerPage = { base: '/', signal: undefined, request: new Request('http://10.0.0.5/', { headers: { cookie: 'consent=all' } }), headers };
    httpRequest(() => 'api/me', { owner: ownerOf(documentOf(page)) });
    await settle();
    expect(fetched[0].headers.get('cookie')).toBe('consent=all');
    expect(keyOf(0)).toBe('http:GET api/me');
    // Whatever a route says later: the page is then sent with no-store
    headers['cache-control'] = 'public, max-age=60';
    expect(keyOf(0)).toBe('http:GET api/me');
  });

  it('transfers nothing on the server for a request with credentials in a page others may receive, unless asked, nor for one that failed', async () => {
    answer = request => request.url.includes('broken') ? new Response('down', { status: 503 }) : Response.json({});
    const page: ServerPage = { base: '/', signal: undefined, request: new Request('http://10.0.0.5/', { headers: { cookie: 'session=abc' } }), headers: { 'Cache-Control': 'max-age=60' } };
    const owner = ownerOf(documentOf(page));
    const resources = [
      httpRequest(() => 'api/me', { owner }),
      httpRequest(() => 'api/me', { owner, transfer: true }),
      httpRequest(() => ({ url: 'api/public', credentials: 'omit' }), { owner }),
      httpRequest(() => ({ url: 'api/broken', credentials: 'omit' }), { owner, transfer: true }),
      httpRequest(() => 'https://evil.example/a', { owner })
    ];
    await settle();
    expect(resources.map(resource => resource.status())).toEqual(['resolved', 'resolved', 'resolved', 'error', 'resolved']);
    expect(created.map((_, index) => keyOf(index))).toEqual([undefined, 'http:GET api/me', expect.stringMatching(/^http:GET api\/public #[0-9a-z]+$/), undefined, 'http:GET https://evil.example/a']);
  });

  it('tells xd prerender the requests that failed, but the ones answered from 400 to 499 and the ones aborted', async () => {
    const key = Symbol.for('xaendar.failedRequests');
    const failed: Array<{ url: string, error: unknown }> = [];
    vi.stubGlobal(key as unknown as string, failed);
    answer = request => {
      if (request.url.endsWith('refused')) {
        throw new TypeError('fetch failed');
      }

      return request.url.endsWith('missing') ? new Response('', { status: 404 }) : request.url.endsWith('down') ? new Response('', { status: 503 }) : Response.json({});
    };
    const owner = ownerOf(documentOf({ base: '/', signal: undefined }));
    ['api/refused', 'api/missing', 'api/down', 'api/fine'].forEach(url => httpRequest(() => url, { owner }));
    httpRequest(() => 'api/refused?disposed', { owner })[Symbol.dispose]();
    await settle();
    Reflect.deleteProperty(globalThis, key);
    expect(failed).toEqual([{ url: 'api/refused', error: new TypeError('fetch failed') }, { url: 'api/down', error: expect.any(HttpError) }]);

    // A server answering requests keeps none
    httpRequest(() => 'api/down', { owner });
    await settle();
    expect(failed).toHaveLength(2);
  });

  it('keys a request by a digest of its credentials and headers too, so that one the server left out never takes the value of another', async () => {
    const page: ServerPage = { base: '/', signal: undefined, request: new Request('http://10.0.0.5/', { headers: { cookie: 'session=abc' } }), headers: { 'Cache-Control': 'max-age=60' } };
    const owner = ownerOf(documentOf(page));
    httpRequest(() => 'api/me', { owner });
    httpRequest(() => ({ url: 'api/me', credentials: 'omit' }), { owner });
    httpRequest(() => ({ url: 'api/me', credentials: 'omit', headers: { 'Accept-Language': 'it' } }), { owner });
    await settle();
    const keys = created.map((_, index) => keyOf(index));
    expect(keys).toEqual([undefined, expect.stringMatching(/^http:GET api\/me #[0-9a-z]+$/), expect.stringMatching(/^http:GET api\/me #[0-9a-z]+$/)]);
    expect(new Set(keys).size).toBe(3);
    flags.server = false;
    httpRequest(() => 'api/me', { owner: ownerOf(documentOf()) });
    httpRequest(() => ({ url: 'api/me', credentials: 'omit' }), { owner: ownerOf(documentOf()) });
    httpRequest(() => ({ url: 'api/me', headers: { 'X-Api-Key': 'secret-of-the-server' } }), { owner: ownerOf(documentOf()) });
    await settle();
    // The browser computes the key the server wrote, and a header value never shows in it
    expect([keyOf(3), keyOf(4)]).toEqual(['http:GET api/me', keys[1]]);
    expect(keyOf(5)).toMatch(/^http:GET api\/me #[0-9a-z]+$/);
    expect(keyOf(5)).not.toContain('secret');
  });

  it('writes the failure of a request of a page on the console of the server, none of a request it no longer needs nor of a document without page', async () => {
    const report = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const page: ServerPage = { base: '/', signal: undefined, request: new Request('http://10.0.0.5/users') };
    const id = signals.signal(1);
    answer = request => request.url.endsWith('/1') ? new Promise((_, reject) => setTimeout(reject, 5, new Error('late'))) : new Response('<!doctype html>');
    httpRequest(() => `api/users/${id()}`, { owner: ownerOf(documentOf(page)) }).status();
    httpRequest(() => 'api/users/2', { owner: ownerOf(documentOf()) }).status();
    id.set(2);
    await settle();
    expect(fetched).toHaveLength(3);
    expect(report.mock.calls).toEqual([['%s', '@xaendar/http: GET api/users/2 failed while the server rendered /users:', expect.any(SyntaxError)]]);
    report.mockRestore();
  });

  it('writes the request a page was given up waiting for, aborted with its component', async () => {
    const report = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const page = new AbortController();
    const late = new DOMException('Too late', 'TimeoutError');
    const id = signals.signal<number | undefined>(1);
    answer = ({ signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(late)));
    httpRequest(() => id() === undefined ? undefined : 'api/never', { owner: ownerOf(documentOf({ base: '/', signal: page.signal })) });
    await settle();
    page.abort(late);
    id.set(undefined);
    await settle();
    expect(report.mock.calls).toEqual([['%s', '@xaendar/http: GET api/never failed while the server rendered a page:', late]]);
    report.mockRestore();
  });

  it('records nothing in the bundle of the browser', async () => {
    flags.server = false;
    answer = () => new Response('down', { status: 503 });
    httpRequest(() => 'api/me', { owner: ownerOf(documentOf()) });
    await settle();
    expect(keyOf(0)).toBe('http:GET api/me');
  });
});
