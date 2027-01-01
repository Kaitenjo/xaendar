import { format } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../models/http-error/http-error.model';
import type { ServerPage } from '../../types/server-page.type';
import { prepareRequest } from '../prepare-request/prepare-request.utils';
import { reportFailure } from './report-failure.utils';

const REQUEST = prepareRequest({ url: 'api/users', params: { q: 'a' } });
const PAGE: ServerPage = { base: '/', signal: undefined, request: new Request('https://shop.example/users?token=secret') };

/**
 * The error of an answer with a status.
 */
function answered(status: number, address = ''): HttpError {
  return new HttpError(Object.defineProperties(new Response(null, { status, statusText: 'Failed', headers: { 'Set-Cookie': 'session=1' } }), { url: { value: address } }), { email: 'ada@example.com' });
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('reportFailure()', () => {
  it('writes the request, the path of the page and the error, never the answer, whose headers may hold a session', () => {
    const error = new TypeError('fetch failed');
    reportFailure(PAGE, REQUEST, error);
    reportFailure({ base: '/', signal: undefined }, REQUEST, answered(503));
    // Written by `xd prerender`
    reportFailure({ base: '/', signal: undefined, url: '/products/1?q=a' }, REQUEST, error);
    expect(vi.mocked(console.error).mock.calls).toEqual([
      ['%s', '@xaendar/http: GET api/users?q=a failed while the server rendered /users:', error],
      ['%s', '@xaendar/http: GET api/users?q=a failed while the server rendered a page:', answered(503).message],
      ['%s', '@xaendar/http: GET api/users?q=a failed while the server rendered /products/1:', error]
    ]);
  });

  it('names the whole address that answered, which the message of the error leaves out', () => {
    const error = answered(503, 'http://10.0.3.17:8080/api/users?q=a');
    expect(error.message).toBe('HTTP 503 Failed for /api/users');
    reportFailure(PAGE, REQUEST, error);
    expect(console.error).toHaveBeenCalledWith('%s', '@xaendar/http: GET api/users?q=a failed while the server rendered /users:', 'HTTP 503 Failed for http://10.0.3.17:8080/api/users?q=a');
  });

  it('writes one line with the error whatever the URL holds, a placeholder of the console or a line break', () => {
    reportFailure({ ...PAGE, request: new Request('https://shop.example/citt%c3%a0') }, prepareRequest('api/%c3%a8?q=a\n[error] forged\u001b[2J\u2028[error] again'), answered(503));
    expect(format(...vi.mocked(console.error).mock.calls[0])).toBe('@xaendar/http: GET api/%c3%a8?q=a%0A[error] forged%1B[2J%E2%80%A8[error] again failed while the server rendered /citt%c3%a0: HTTP 503 Failed');
  });

  it('writes the statuses out of 4xx, the answers of an API that works', () => {
    for (const status of [400, 404, 499]) {
      reportFailure(PAGE, REQUEST, answered(status));
    }

    expect(console.error).not.toHaveBeenCalled();
    reportFailure(PAGE, REQUEST, answered(500));
    reportFailure(PAGE, REQUEST, answered(304));
    expect(console.error).toHaveBeenCalledTimes(2);
  });

  it('writes nothing for a request aborted, or once its page is', () => {
    reportFailure(PAGE, REQUEST, new DOMException('Aborted', 'AbortError'));
    reportFailure({ ...PAGE, signal: AbortSignal.abort() }, REQUEST, new Error('late'));
    expect(console.error).not.toHaveBeenCalled();
    // What an interceptor throws may be anything
    reportFailure(PAGE, REQUEST, undefined);
    expect(console.error).toHaveBeenCalledOnce();
  });

  it('writes the request a page waited for until its time was over, which its own error does not name', () => {
    const late = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    reportFailure({ ...PAGE, signal: AbortSignal.abort(late) }, REQUEST, late);
    expect(vi.mocked(console.error).mock.calls).toEqual([['%s', '@xaendar/http: GET api/users?q=a failed while the server rendered /users:', late]]);
  });
});
