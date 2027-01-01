import { describe, expect, it } from 'vitest';
import { HttpError } from '../../models/http-error/http-error.model';
import { readError, readJson, readText } from './response.utils';

describe('readError', () => {
  it('reads the body as JSON whatever its type, as text when it is not, as undefined when it is empty', async () => {
    const problem = new Response('{"title":"Sold out"}', { status: 409, headers: { 'Content-Type': 'application/problem+json', 'Retry-After': '30' } });
    const error = await readError(problem);
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ status: 409, body: { title: 'Sold out' } });
    expect(error.headers.get('retry-after')).toBe('30');
    expect((await readError(new Response('{"title":"Sold out"}', { status: 409 }))).body).toEqual({ title: 'Sold out' });
    expect((await readError(new Response('<h1>Bad gateway</h1>', { status: 502 }))).body).toBe('<h1>Bad gateway</h1>');
    expect((await readError(new Response(null, { status: 503 }))).body).toBeUndefined();
  });

  it('gives the status alone when the body is cut by the network or was read by an interceptor', async () => {
    const cut = new Response(new ReadableStream({ start: controller => controller.error(new TypeError('terminated')) }), { status: 500 });
    expect(await readError(cut)).toMatchObject({ status: 500, body: undefined });
    const read = new Response('{"title":"Sold out"}', { status: 409 });
    await read.text();
    expect(await readError(read)).toMatchObject({ status: 409, body: undefined });
  });

  it('throws what aborts the request while the body comes, under its own name', async () => {
    for (const name of ['AbortError', 'TimeoutError']) {
      const reason = new DOMException('Over', name);
      await expect(readError(new Response(new ReadableStream({ start: controller => controller.error(reason) }), { status: 500 }))).rejects.toBe(reason);
    }
  });
});

describe('readJson', () => {
  it('reads the body as JSON, an empty one as undefined', async () => {
    expect(await readJson(new Response('{"a":1}'))).toEqual({ a: 1 });
    expect(await readJson(new Response(null, { status: 204 }))).toBeUndefined();
  });

  it('throws an HttpError for a status out of 200-299', async () => {
    await expect(readJson(new Response('no', { status: 404 }))).rejects.toBeInstanceOf(HttpError);
  });
});

describe('readText', () => {
  it('reads the body as text', async () => {
    expect(await readText(new Response('hello'))).toBe('hello');
  });

  it('throws an HttpError for a status out of 200-299', async () => {
    await expect(readText(new Response('no', { status: 500 }))).rejects.toMatchObject({ status: 500 });
  });
});
