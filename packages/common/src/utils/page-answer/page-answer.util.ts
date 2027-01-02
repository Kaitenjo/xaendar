import { fillPageTemplate, isRedirectPage, type RenderedPage, streamPageTemplate } from '../rendered-page/rendered-page.util';
import { getTextDirection } from '../text-direction/text-direction.util';
import { toSameOriginPath } from '../url/url.util';

/**
 * The comment of the template the HTML of a page takes the place of.
 */
export const OUTLET = '<!--xd-ssr-->';

/**
 * The header `@xaendar/http` marks with the requests a page sends to its site while the server renders it.
 */
export const PAGE_REQUEST = 'x-xaendar-page';

/**
 * The `Cache-Control` of a rendered page, which its route may replace: it is the one of its visitor alone, whose cookies may change it.
 */
export const PAGE_CACHE_CONTROL = 'private, no-cache';

/**
 * Gives the page answered when one cannot be: the root component without content. The cookies the page
 * had set are sent all the same, for no cache to keep: an API that renewed the session of the visitor refuses the one before it.
 *
 * @param html - The HTML of the root component.
 * @param cookies - The values of the `Set-Cookie` of the page which failed, if any.
 * @param locale - The language asked for, in an application with every language in one build.
 * @returns The page, a 500.
 */
export function createFailedPage(html: string, cookies: readonly string[] = [], locale?: string): RenderedPage {
  return { html, status: 500, ...(cookies.length && { headers: { 'cache-control': 'no-store', 'set-cookie': [...cookies] } }), ...(locale && { lang: locale, dir: getTextDirection(locale) }) };
}

/**
 * Writes on the console why a page failed, with its path: the error alone may not tell which page threw it, or ran out of time.
 * Its query string is left out, as it may hold what only its visitor knows.
 *
 * @param url - The URL of the page.
 * @param error - What failed.
 */
export function reportFailedPage(url: string, error: unknown): void {
  // The path apart from the message, where the console would read its `%c3` as a format, and lose the error
  console.error('@xaendar/common: the page %s failed, answered with a 500:', toLoggedPath(url), error);
}

/**
 * Writes on the console that the request of a page being rendered reached the server of the pages (see {@link PAGE_REQUEST}), which
 * answers it with a 404: its page would send it again, endlessly.
 *
 * @param pathname - The path of the request.
 */
export function reportPageRequest(pathname: string): void {
  console.error(`@xaendar/common: a page requested ${pathname}, which no API answers: the request reached the server of the pages, which answered it with a 404. Check its URL, the proxy in front of the server, and the origin ssr.origin or withServerOrigin() gives`);
}

/**
 * Gives the path of a page the console names, without its query string.
 *
 * @param url - The URL of the page.
 * @returns The path.
 */
export function toLoggedPath(url: string): string {
  return toSameOriginPath(url).replace(/\?.*/, '');
}

/**
 * Gives the status and the headers a page is answered with: a redirect with its status and its `Location`, any other page with its
 * status, 200 by default, both with the headers its routes give, but the one the server writes itself.
 *
 * @param page - The page.
 * @param vary - The headers of the request the server chose the page by, if any.
 * @returns The status and the headers.
 */
export function getPageHead(page: RenderedPage, vary?: string): { status: number, headers: Record<string, string | string[]> } {
  return isRedirectPage(page)
    ? { status: page.status!, headers: { ...headersBut(page, 'location', vary), Location: page.location } }
    : { status: page.status ?? 200, headers: { ...headersBut(page, 'content-type', vary), 'Content-Type': 'text/html; charset=utf-8' } };
}

/**
 * Writes the document of a page: its HTML in place of the outlet of the template and its head in place of the one of the template,
 * followed by its parts for a page `renderToStream` renders.
 *
 * @param template - The template.
 * @param page - The page.
 * @returns The document, or its bytes as they are ready.
 */
export function writeDocument(template: string, page: RenderedPage): string | ReadableStream<Uint8Array<ArrayBuffer>> {
  return page.stream ? streamPageTemplate(template, OUTLET, page) : fillPageTemplate(template, OUTLET, page);
}

/**
 * Tells whether a response has no body: the one of a `HEAD` request, or with a status without one. A server writing it all the same
 * may throw.
 *
 * @param method - The method of the request.
 * @param status - The status of the response.
 * @returns `true` when it has none.
 */
export function hasNoBody(method: string | undefined, status: number): boolean {
  return method === 'HEAD' || status < 200 || status === 204 || status === 205 || status === 304;
}

/**
 * Ends the parts of a page nobody will read, which would be rendered to the end otherwise: nothing else tells it to a page rendered
 * in a worker, or whose entry ignores the signal of its request. Does nothing for the ones a document reads already, which ends them.
 *
 * @param stream - The parts, if any, or the document they follow.
 */
export function cancelParts(stream: ReadableStream | undefined): void {
  stream?.cancel().catch(() => undefined);
}

/**
 * Gives the headers of a page without the one the server writes itself, whatever its case: a route or a guard naming it too
 * (`content-type`, `location`) would have Node send it twice. What the server varies the page on is added to the `Vary` of
 * the page: a cache reading one of the two alone would give the page to who asks for another.
 *
 * @param page - The page.
 * @param own - The name of the header the server writes, in lower case.
 * @param vary - The headers of the request the server chose the page by, if any.
 * @returns The other headers.
 */
function headersBut(page: RenderedPage, own: string, vary: string | undefined): Record<string, string | string[]> {
  const headers = Object.fromEntries(Object.entries(page.headers ?? {}).filter(([name]) => name.toLowerCase() !== own));
  if (vary !== undefined) {
    const name = Object.keys(headers).find(name => name.toLowerCase() === 'vary') ?? 'Vary';
    headers[name] = addVary([headers[name] ?? []].flat().join(', '), vary);
  }

  return headers;
}

/**
 * Adds the fields of a `Vary` to another one, but the ones it names already, whatever their case. `*`, by which no request gets
 * the answer to another, stays alone: a cache may read it only so.
 *
 * @param given - The `Vary` of a page, empty without any.
 * @param vary - The fields to add.
 * @returns The value of the header.
 */
function addVary(given: string, vary: string): string {
  const fields = given.split(',').map(field => field.trim()).filter(Boolean);
  const named = new Set(fields.map(field => field.toLowerCase()));
  return named.has('*') ? '*' : [...fields, ...vary.split(', ').filter(field => !named.has(field.toLowerCase()))].join(', ');
}
