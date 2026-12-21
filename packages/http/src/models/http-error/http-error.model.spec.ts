import { describe, expect, it } from 'vitest';
import { HttpError } from './http-error.model';

describe('HttpError', () => {
  it('holds the status and the response, named in its message', () => {
    const response = new Response('missing', { status: 404, statusText: 'Not Found' });
    Object.defineProperty(response, 'url', { value: 'https://api.example.com/users/7' });
    const error = new HttpError(response);
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ name: 'HttpError', status: 404, statusText: 'Not Found', url: 'https://api.example.com/users/7', response });
    expect(error.message).toBe('HTTP 404 Not Found for https://api.example.com/users/7');
  });

  it('leaves out of its message what the response does not give', () => {
    expect(new HttpError(new Response(null, { status: 500 })).message).toBe('HTTP 500');
  });
});
