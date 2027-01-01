import { runInNewContext } from 'node:vm';
import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import type { HttpBody } from '../../types/http-request.type';
import { prepareRequest, sameRequest } from './prepare-request.utils';

/**
 * What an API takes, described as most code does.
 */
interface NewOrder {
  readonly productId: string;
}

/**
 * One whose field has the name of a method of the functions.
 */
interface Ticket {
  readonly call: string;
}

/**
 * A class of an application.
 */
class Order implements NewOrder {
  constructor(public readonly productId: string) {
  }
}

describe('prepareRequest', () => {
  it('reads a string as the URL of a GET', () => {
    expect(prepareRequest('api/users')).toMatchObject({ method: 'GET', url: 'api/users', headers: [], body: undefined, credentials: undefined });
  });

  it('writes the method in capitals and the names of the headers in lower case, sorted', () => {
    expect(prepareRequest({ url: 'a', method: 'post', headers: { 'X-B': '2', Accept: 'text/plain', 'x-a': '1' }, credentials: 'include' })).toMatchObject({
      method: 'POST',
      headers: [['accept', 'text/plain'], ['x-a', '1'], ['x-b', '2']],
      credentials: 'include'
    });
  });

  it('keeps a header given twice under names differing by their case', () => {
    expect(prepareRequest({ url: 'a', headers: { 'X-A': '1', 'x-a': '2' } }).headers).toEqual([['x-a', '1'], ['x-a', '2']]);
  });

  it.each([
    ['a URL without a query', 'api/items', 'api/items?page=2&tag=a&tag=b&on=true'],
    ['a URL holding a query', 'api/items?sort=name', 'api/items?sort=name&page=2&tag=a&tag=b&on=true'],
    ['a URL ending its query with ?', 'api/items?', 'api/items?page=2&tag=a&tag=b&on=true'],
    ['a URL ending its query with &', 'api/items?sort=name&', 'api/items?sort=name&page=2&tag=a&tag=b&on=true'],
    ['a URL holding a fragment', 'api/items#top', 'api/items?page=2&tag=a&tag=b&on=true#top']
  ])('adds the parameters to the query of %s, encoded, leaving out null and undefined', (_, url, expected) => {
    expect(prepareRequest({ url, params: { page: 2, tag: ['a', 'b'], on: true, off: null, none: undefined } }).url).toBe(expected);
  });

  it('encodes the parameters and keeps a URL whose parameters give nothing', () => {
    expect(prepareRequest({ url: 'search', params: { q: 'a&b c' } }).url).toBe('search?q=a%26b+c');
    expect(prepareRequest({ url: 'search', params: { q: undefined, tags: [] } }).url).toBe('search');
  });

  it.each([
    ['a plain object', { name: 'Ada' }, '{"name":"Ada"}'],
    ['an object without prototype', Object.assign(Object.create(null) as object, { id: 1 }), '{"id":1}'],
    ['an instance of a class', new Order('p1'), '{"productId":"p1"}'],
    ['an object giving its own JSON', new Date(0), '"1970-01-01T00:00:00.000Z"'],
    ['an array', [1, 2], '[1,2]'],
    ['a number', 42, '42'],
    ['a boolean', false, 'false']
  ])('sends %s as JSON, typed', (_, body, text) => {
    expect(prepareRequest({ url: 'a', method: 'POST', body })).toMatchObject({ body: text, headers: [['content-type', 'application/json']] });
  });

  it('keeps the type the headers give a JSON body', () => {
    expect(prepareRequest({ url: 'a', method: 'POST', body: { a: 1 }, headers: { 'Content-Type': 'application/merge-patch+json' } })).toMatchObject({ body: '{"a":1}', headers: [['content-type', 'application/merge-patch+json']] });
  });

  it.each([
    ['a text', 'text'],
    ['a FormData', new FormData()],
    ['a URLSearchParams', new URLSearchParams('a=1')],
    ['a Blob', new Blob(['a'])],
    ['a File', new File(['a'], 'a.txt')],
    ['a buffer', new ArrayBuffer(1)],
    ['a view of a buffer', new Uint8Array(1)],
    ['a stream', new ReadableStream()],
    ['a buffer of another window', runInNewContext('new ArrayBuffer(1)') as ArrayBuffer]
  ])('sends %s as fetch takes it', (_, body) => {
    const prepared = prepareRequest({ url: 'a', method: 'POST', body });
    expect(prepared.body).toBe(body);
    expect(prepared.headers).toEqual([]);
  });

  it('sends as they are the Blob and the FormData of a DOM giving them no tag', () => {
    class Untagged {
    }

    vi.stubGlobal('Blob', Untagged);
    const body = new Untagged();
    expect(prepareRequest({ url: 'a', method: 'POST', body }).body).toBe(body);
    vi.unstubAllGlobals();
  });

  it('takes a body typed by an interface or a class, never what JSON writes as nothing or as {}', () => {
    expectTypeOf<NewOrder>().toExtend<HttpBody>();
    expectTypeOf<Order>().toExtend<HttpBody>();
    expectTypeOf<readonly NewOrder[]>().toExtend<HttpBody>();
    expectTypeOf<Ticket>().toExtend<HttpBody>();
    expectTypeOf<Date>().toExtend<HttpBody>();
    expectTypeOf<() => NewOrder>().not.toExtend<HttpBody>();
    expectTypeOf<Map<string, string>>().not.toExtend<HttpBody>();
    expectTypeOf<ReadonlySet<string>>().not.toExtend<HttpBody>();
    expectTypeOf<Promise<NewOrder>>().not.toExtend<HttpBody>();
    expectTypeOf<undefined>().not.toExtend<HttpBody>();
  });
});

describe('sameRequest', () => {
  it('takes as the same the requests whose options alone differ, which the answer does not depend on', () => {
    const plain = prepareRequest('a');
    const told = prepareRequest({ url: 'a', cache: 'no-store', keepalive: true, priority: 'high', timeout: 100 });
    expect(told).toMatchObject({ cache: 'no-store', keepalive: true, priority: 'high', timeout: 100 });
    expect(sameRequest(plain, told)).toBe(true);
  });

  it('compares the method, the URL, the credentials, the headers and a body written as text', () => {
    const request = { url: 'a', method: 'POST', headers: { a: '1' }, body: { x: 1 } };
    expect(sameRequest(prepareRequest(request), prepareRequest({ ...request, body: { x: 1 } }))).toBe(true);
    expect(sameRequest(prepareRequest(request), prepareRequest({ ...request, body: { x: 2 } }))).toBe(false);
    expect(sameRequest(prepareRequest(request), prepareRequest({ ...request, headers: { a: '2' } }))).toBe(false);
    expect(sameRequest(prepareRequest(request), prepareRequest({ ...request, credentials: 'omit' }))).toBe(false);
    expect(sameRequest(prepareRequest(request), prepareRequest({ ...request, headers: { b: '1' } }))).toBe(false);
    expect(sameRequest(prepareRequest(request), prepareRequest({ ...request, headers: {} }))).toBe(false);
    expect(sameRequest(prepareRequest(request), prepareRequest({ ...request, method: 'PUT' }))).toBe(false);
    expect(sameRequest(prepareRequest('a'), prepareRequest('b'))).toBe(false);
  });

  it('takes a string and the same request written as an object as the same', () => {
    expect(sameRequest(prepareRequest('api/users'), prepareRequest({ url: 'api/users' }))).toBe(true);
  });

  it('holds the body once', () => {
    const { body, ...rest } = prepareRequest({ url: 'a', method: 'POST', body: { text: 'only once' } });
    expect(body).toBe('{"text":"only once"}');
    expect(JSON.stringify(rest)).not.toContain('only once');
  });

  it('tells no values apart that run into each other', () => {
    expect(sameRequest(prepareRequest({ url: 'a', headers: { b: 'c' } }), prepareRequest({ url: 'a', headers: { 'b,c': '' } }))).toBe(false);
  });

  it('compares a body that is not text by identity', () => {
    const form = new FormData();
    expect(sameRequest(prepareRequest({ url: 'a', method: 'POST', body: form }), prepareRequest({ url: 'a', method: 'POST', body: form }))).toBe(true);
    expect(sameRequest(prepareRequest({ url: 'a', method: 'POST', body: form }), prepareRequest({ url: 'a', method: 'POST', body: new FormData() }))).toBe(false);
  });

  it('tells an empty body from one that is not text and from none, both ways', () => {
    const empty = prepareRequest({ url: 'a', method: 'POST', body: '' });
    const form = prepareRequest({ url: 'a', method: 'POST', body: new FormData() });
    const none = prepareRequest({ url: 'a', method: 'POST' });
    expect([sameRequest(empty, form), sameRequest(form, empty), sameRequest(empty, none), sameRequest(none, empty)]).toEqual([false, false, false, false]);
    expect([sameRequest(empty, prepareRequest({ url: 'a', method: 'POST', body: '' })), sameRequest(none, prepareRequest({ url: 'a', method: 'POST' }))]).toEqual([true, true]);
  });
});
