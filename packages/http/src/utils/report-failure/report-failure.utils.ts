import { HttpError } from '../../models/http-error/http-error.model';
import type { ServerPage } from '../../types/server-page.type';
import { describeStatus } from '../describe-status/describe-status.utils';
import type { PreparedRequest } from '../prepare-request/prepare-request.utils';

/**
 * Writes on the console of the server that a request of a page failed: its visitor sees the page without the data, answered
 * with its usual status, and whoever runs the site would learn it from nobody.
 *
 * N.B. Deliberate: nothing for a status 4xx, the answer of an API that works (a product that is no more, a guest asking for
 * their account), which would be written at each visit; nor for a request aborted, its visitor having left or the page being
 * over, which is no failure. One still waiting when the time of the page ends (`AbortSignal.timeout`) is written: it is why
 * the page failed, whose error names no request. Of an `HttpError` it names the whole address, which its message leaves out
 * of the page, but not the answer, whose headers may hold a session and whose body the data of the visitor.
 *
 * @param page - The page.
 * @param request - The request.
 * @param error - What it failed with.
 */
export function reportFailure(page: ServerPage, request: PreparedRequest, error: unknown): void {
  const failed = error instanceof HttpError;
  const reason = (page.signal?.aborted ? page.signal.reason : error) as Partial<Error> | undefined;
  if (failed && error.status >= 400 && error.status < 500 || reason?.name === 'AbortError') {
    return;
  }

  const address = page.request?.url ?? page.url;
  const path = address === undefined ? 'a page' : new URL(address, 'http://localhost').pathname;
  // A URL made of what the visitor wrote holds no line of its own
  const url = request.url.replace(/[\p{Cc}\u2028\u2029]/gu, encodeURIComponent);
  // Not as the format, whose `%c`, in a URL written with `%c3%a8`, would take the error away
  console.error('%s', `@xaendar/http: ${request.method} ${url} failed while the server rendered ${path}:`, failed ? describeStatus(error, error.url) : error);
}
