import { describe, expect, it } from 'vitest';
import { HttpError } from '../../models/http-error/http-error.model';
import { readJson, readText } from './response.utils';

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
