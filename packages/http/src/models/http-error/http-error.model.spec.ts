import { describe, expect, it } from 'vitest';
import { HttpError } from './http-error.model';

describe('HttpError', () => {
  it('holds the status, the headers and the body, its message naming the path alone', () => {
    const response = new Response('missing', { status: 404, statusText: 'Not Found' });
    Object.defineProperty(response, 'url', { value: 'http://10.0.3.17:8080/users/7?token=secret' });
    const error = new HttpError(response, { title: 'No such user' });
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ name: 'HttpError', status: 404, statusText: 'Not Found', url: 'http://10.0.3.17:8080/users/7?token=secret', headers: response.headers, body: { title: 'No such user' } });
    expect(error.message).toBe('HTTP 404 Not Found for /users/7');
  });

  it('leaves out of its message what the response does not give', () => {
    expect(new HttpError(new Response(null, { status: 500 }), undefined).message).toBe('HTTP 500');
  });
});
