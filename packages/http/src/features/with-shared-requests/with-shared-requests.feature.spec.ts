import { inject, provideRoot, resetRoot } from '@xaendar/di';
import { getEventListeners } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpClient } from '../../models/http-client/http-client.model';
import { HTTP_SCOPE } from '../../tokens/http-scope.token';
import type { HttpRequest } from '../../types/http-request.type';
import type { ServerPage } from '../../types/server-page.type';
import { prepareRequest } from '../../utils/prepare-request/prepare-request.utils';
import { provideHttp } from '../../utils/provide-http/provide-http.utils';
import { readJson } from '../../utils/response/response.utils';
import { send } from '../../utils/send/send.utils';
import { withInterceptors } from '../with-interceptors/with-interceptors.feature';
import { withSharedRequests } from './with-shared-requests.feature';

const PAGE = Symbol.for('xaendar.page');

/**
 * A request `fetch` received, answered when the spec says.
 */
type Fetched = { readonly url: string, readonly method: string, readonly signal: AbortSignal, readonly answer: (response?: Response) => void, readonly fail: (error: Error) => void };

const fetched = new Array<Fetched>();
let document: Node;

/**
 * Creates the client of a document sharing its requests, the one of a page rendered on the server when it is given.
 */
async function clientOf(page?: Partial<ServerPage>): Promise<HttpClient> {
  await provideRoot([...provideHttp(withSharedRequests(), withInterceptors([(request, next) => next(request)]))]);
  document = { nodeType: 9, parentNode: null, baseURI: 'https://shop.example/', ...(page && { [PAGE]: { base: '/', signal: undefined, ...page } }) } as unknown as Node;
  return inject(document, HttpClient);
}

/**
 * Sends a request as `httpRequest()` does.
 */
function load(request: string | HttpRequest, signal?: AbortSignal): Promise<unknown> {
  return send(inject(document, HTTP_SCOPE), prepareRequest(request), signal, readJson, { json: true, whole: true, reads: true });
}

/**
 * Lets the requests sent reach `fetch`, and the answers their callers.
 */
function settle(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve));
}

beforeEach(() => {
  vi.stubGlobal('fetch', ({ url, method }: Request, { signal }: { signal: AbortSignal }) => new Promise<Response>((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    fetched.push({ url, method, signal, answer: (response = Response.json({ stamp: fetched.length })) => resolve(response), fail: reject });
  }));
});

afterEach(() => {
  resetRoot();
  vi.unstubAllGlobals();
  fetched.length = 0;
});

describe('withSharedRequests', () => {
  it('sends the equal requests asked for meanwhile once, each caller with an object of its own, and asks again later', async () => {
    const http = await clientOf();
    const answers = [http.json('a'), http.json('a'), load('a'), http.json({ url: 'a', headers: { 'X-Page': '1' } }), http.json({ url: 'a', credentials: 'omit' }), http.json({ url: 'a', cache: 'no-cache' }), http.json('b')];
    await settle();
    expect(fetched).toHaveLength(5);
    fetched.forEach(({ answer }) => answer());
    const values = await Promise.all(answers);
    expect(values.slice(0, 3)).toEqual([values[0], values[0], values[0]]);
    expect(new Set(values).size).toBe(7);
    const later = http.text({ url: 'a', headers: { Accept: 'application/json' } });
    await settle();
    expect(fetched).toHaveLength(6);
    fetched[5].answer(new Response('later'));
    expect(await later).toBe('later');
  });

  it('shares neither fetch(), nor no-store, nor another method', async () => {
    const http = await clientOf();
    const answers = [http.fetch('a'), http.fetch('a'), http.json({ url: 'a', cache: 'no-store' }), http.json({ url: 'a', cache: 'no-store' }), load({ url: 'a', method: 'POST', body: {} }), load({ url: 'a', method: 'POST', body: {} })];
    await settle();
    expect(fetched).toHaveLength(6);
    fetched.forEach(({ answer }) => answer());
    await Promise.all(answers);
  });

  it('gives an answer once its body is whole', async () => {
    const http = await clientOf();
    let body!: ReadableStreamDefaultController<Uint8Array>;
    const read = vi.fn();
    void http.text('a').then(read);
    await settle();
    fetched[0].answer(new Response(new ReadableStream({
      start(controller) {
        body = controller;
      }
    })));
    body.enqueue(new TextEncoder().encode('first '));
    await settle();
    expect(read).not.toHaveBeenCalled();
    body.enqueue(new TextEncoder().encode('last'));
    body.close();
    await settle();
    expect(read).toHaveBeenCalledWith('first last');
  });

  it('lets a caller leave alone, and aborts the request with the last one', async () => {
    const http = await clientOf();
    const callers = [new AbortController(), new AbortController(), new AbortController()];
    const answers = callers.slice(0, 2).map(({ signal }) => http.json('a', signal));
    await settle();
    callers[0].abort(new Error('left'));
    await expect(answers[0]).rejects.toThrow('left');
    expect(fetched[0].signal.aborted).toBe(false);
    fetched[0].answer();
    await expect(answers[1]).resolves.toEqual({ stamp: 1 });
    // Once answered, nothing is left to abort
    callers[1].abort();
    expect(fetched[0].signal.aborted).toBe(false);

    const last = http.json('a', callers[2].signal);
    await settle();
    callers[2].abort(new Error('left'));
    // Sent in the task of the abort, as a reload() does
    const next = http.json('a');
    await expect(last).rejects.toThrow('left');
    await settle();
    expect(fetched.map(({ signal }) => signal.aborted)).toEqual([false, true, false]);
    fetched[2].answer();
    await expect(next).resolves.toEqual({ stamp: 3 });
  });

  it('sends nothing for a caller gone before its turn', async () => {
    await provideRoot([...provideHttp(withSharedRequests(), withInterceptors([async (request, next) => {
      await settle();
      return next(request);
    }]))]);
    const http = inject({ nodeType: 9, parentNode: null, baseURI: 'https://shop.example/' } as unknown as Node, HttpClient);
    const caller = new AbortController();
    const answer = http.json('a', caller.signal);
    caller.abort(new Error('left'));
    await expect(answer).rejects.toThrow('left');
    expect(fetched).toEqual([]);
  });

  it('gives every caller the failure of the request, then sends it again', async () => {
    const http = await clientOf({});
    const answers = [http.json('https://api.example/a'), http.json('https://api.example/a')];
    await settle();
    fetched[0].fail(new TypeError('fetch failed'));
    await Promise.all(answers.map(answer => expect(answer).rejects.toThrow('fetch failed')));
    const refused = [http.json('https://api.example/a'), http.json('https://api.example/a')];
    await settle();
    fetched[1].answer(new Response('down', { status: 503 }));
    await Promise.all(refused.map(answer => expect(answer).rejects.toMatchObject({ status: 503, body: 'down' })));
    void http.json('https://api.example/a');
    await settle();
    expect(fetched).toHaveLength(3);
  });

  it('gives the status of an error whose body is cut, as without it, and the failure of a good answer', async () => {
    const http = await clientOf();
    const cut = (status: number): Response => new Response(new ReadableStream({ pull: controller => controller.error(new TypeError('terminated')) }), { status });
    const answers = Promise.allSettled([http.json('a'), http.json('a'), http.json('b')]);
    await settle();
    fetched[0].answer(cut(503));
    fetched[1].answer(cut(200));
    const [first, second, good] = await answers;
    expect([first, second]).toMatchObject(Array(2).fill({ reason: { name: 'HttpError', status: 503, body: undefined } }));
    expect(good).toMatchObject({ reason: { name: 'TypeError', message: 'terminated' } });
  });

  it('leaves nothing listening to the abort of a caller once it is answered: its signal may last as long as the application', async () => {
    const any = vi.spyOn(AbortSignal, 'any');
    const http = await clientOf();
    const answer = http.json('a', new AbortController().signal);
    await settle();
    // The one given in place of the signal of fetch, which follows the caller's
    const following = any.mock.results.at(-1)!.value as AbortSignal;
    expect(getEventListeners(following, 'abort')).toHaveLength(1);
    fetched[0].answer();
    await answer;
    expect(getEventListeners(following, 'abort')).toEqual([]);
    any.mockRestore();
  });

  it('serves the whole page on the server, but for an answer setting a cookie', async () => {
    const http = await clientOf({ request: new Request('https://shop.example/') });
    const url = 'https://api.example/a';
    const first = http.json(url);
    await settle();
    fetched[0].answer();
    expect(await first).toEqual({ stamp: 1 });
    expect(await http.json(url)).toEqual({ stamp: 1 });
    const signed = http.json('https://api.example/session');
    await settle();
    fetched[1].answer(Response.json({}, { headers: { 'Set-Cookie': 'a=1' } }));
    await signed;
    void http.json('https://api.example/session');
    await settle();
    expect(fetched).toHaveLength(3);
  });

  it('sends again what was asked before a request that writes, or while it is on its way, never after one that reads', async () => {
    const http = await clientOf({});
    const url = 'https://api.example/rows';
    const first = http.json(url);
    await settle();
    fetched[0].answer();
    await first;
    const queries = [load({ url, method: 'POST', body: {} }), http.fetch({ url, method: 'HEAD' })];
    await settle();
    fetched[1].answer();
    fetched[2].answer();
    await Promise.all(queries);
    expect(await http.json(url)).toEqual({ stamp: 1 });

    const write = http.json({ url, method: 'PUT', body: {} });
    await settle();
    const during = http.json(url);
    await settle();
    expect(fetched).toHaveLength(5);
    fetched[3].fail(new TypeError('fetch failed'));
    await expect(write).rejects.toThrow('fetch failed');
    const after = http.json(url);
    await settle();
    expect(fetched).toHaveLength(6);
    // The one forgotten, answered late, leaves its place to the new one
    fetched[4].answer(Response.json('during'));
    expect(await during).toBe('during');
    const joined = http.json(url);
    await settle();
    fetched[5].answer(Response.json('after'));
    expect([await after, await joined]).toEqual(['after', 'after']);
    expect(fetched).toHaveLength(6);
  });
});
