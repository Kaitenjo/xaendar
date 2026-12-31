import type { RenderedPage } from '../rendered-page/rendered-page.util';

/**
 * The key, on the `Request` of a page the server failed to render, of the cookies the page had set until then, such as the
 * session an API renewed for the visitor: the code answering the failure sends them, else the browser would keep the session
 * the API replaced.
 *
 * N.B. Deliberate: on the request, which is of one page alone, never by its error, which two pages may share. A key of the
 * global symbol registry, since the build of an application holds a copy of this module apart from the one of its server.
 */
const FAILED_PAGE_COOKIES = Symbol.for('xaendar.failedPageCookies');

/**
 * The request of a page, with the cookies kept on it.
 */
type FailedRequest = { [FAILED_PAGE_COOKIES]?: readonly string[] };

/**
 * Gives the cookies the headers of a page set, but the ones Node refuses to send (a control character, a letter out of
 * Latin-1): one of them would have the page of the failure fail too.
 *
 * @param headers - The headers, by name, whatever its case.
 * @returns The values of its `Set-Cookie`.
 */
export function _setCookiesOf(headers: RenderedPage['headers']): string[] {
  return Object.entries(headers ?? {})
    .flatMap(([name, value]) => name.toLowerCase() === 'set-cookie' ? value : [])
    .filter(cookie => /^[\t\x20-\x7e\x80-\xff]*$/.test(cookie));
}

/**
 * Keeps on the request of a page which failed the cookies it had set, for {@link _readFailedPageCookies}.
 *
 * @param request - The request of the page.
 * @param headers - The headers the page had by then.
 */
export function _keepFailedPageCookies(request: Request, headers: RenderedPage['headers']): void {
  const cookies = _setCookiesOf(headers);
  if (cookies.length) {
    (request as FailedRequest)[FAILED_PAGE_COOKIES] = cookies;
  }
}

/**
 * Reads the cookies a page had set when it failed.
 *
 * @param request - The request given to the entry rendering the page.
 * @returns The values of its `Set-Cookie`, `undefined` when it had set none.
 */
export function _readFailedPageCookies(request: Request): readonly string[] | undefined {
  return (request as FailedRequest)[FAILED_PAGE_COOKIES];
}
