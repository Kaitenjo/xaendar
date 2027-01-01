/**
 * Reads a cookie, on the server and in the browser: the value of the first one with the name, decoded as `encodeURIComponent`
 * writes it, or as it is when it cannot be decoded.
 *
 * The `request` a guard, a preload or `render(url, request)` receives is passed as it is: with one its header alone is read, and
 * without, in the browser, the cookies of the document. A server with no request has no cookie to read. A script of the browser
 * never reads an `HttpOnly` cookie: a guard deciding on one asks the API there.
 *
 * The value is what the visitor sends: check it before trusting it.
 *
 * @param name - The name of the cookie, whose case counts.
 * @param source - Where to read it: a request, or the text of its `cookie` header, as Node gives it
 *   (`request.headers.cookie`). By default the cookies of the document, in the browser.
 * @returns The value, `undefined` without the cookie.
 *
 * @example
 * ```ts
 * const theme = readCookie('theme', request);
 * ```
 */
export function readCookie(name: string, source: Pick<Request, 'headers'> | string | null | undefined = globalThis.document?.cookie): string | undefined {
  const cookies = typeof source === 'object' ? source?.headers.get('cookie') : source;
  for (const cookie of cookies?.split(';') ?? []) {
    const index = cookie.indexOf('=');
    if (index === -1 || cookie.slice(0, index).trim() !== name) {
      continue;
    }

    const value = cookie.slice(index + 1).trim();
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }

  return undefined;
}
