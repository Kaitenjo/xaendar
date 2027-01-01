import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { _setCookiesOf } from '../../utils/failed-page/failed-page.util';
import { fillPageTemplate, isRedirectPage, type RenderedPage, streamPageTemplate } from '../../utils/rendered-page/rendered-page.util';
import { getTextDirection } from '../../utils/text-direction/text-direction.util';
import { toSameOriginPath } from '../../utils/url/url.util';
import type { PageTarget } from '../types/destination.type';

/**
 * The comment of the template the HTML of a page takes the place of.
 */
export const OUTLET = '<!--xd-ssr-->';

/**
 * Answers a page, and the page of a failure when its document cannot be written (structured data JSON cannot hold, a number given
 * as the text of a meta) or when Node refuses its status or a header: a status out of range, a `Location` holding a line break, a
 * header `prerendered.json` holds. Does nothing once the code around the handler has answered while the page rendered, as a time
 * limit of its own does: Node would throw for headers sent twice.
 *
 * @param response - The response.
 * @param target - How the page is answered.
 * @param page - The page.
 * @param fallback - The HTML of the page of a failure.
 * @param document - The document of a page `xd prerender` wrote, sent as it is.
 */
export function answerPage(response: ServerResponse, target: PageTarget, page: RenderedPage, fallback: string, document?: string): void {
  if (response.headersSent) {
    cancelParts(page.stream);
    return;
  }

  try {
    sendPage(response, target, page, document);
  } catch (error) {
    reportFailedPage(response.req, error);
    cancelParts(page.stream);
    // The status refused left its reason phrase on the response, and the headers before the refused one, which the 500 would be sent with
    response.statusMessage = '';
    response.getHeaderNames().forEach(name => response.removeHeader(name));
    sendPage(response, target, createFailedPage(target, fallback, _setCookiesOf(page.headers)));
  }
}

/**
 * Gives the page answered when one cannot be: the root component without content, in the language asked for. The cookies the page
 * had set are sent all the same, for no cache to keep: an API that renewed the session of the visitor refuses the one before it.
 *
 * @param target - How the page is answered.
 * @param html - The HTML of the root component.
 * @param cookies - The values of the `Set-Cookie` of the page which failed, if any.
 * @returns The page, a 500.
 */
export function createFailedPage({ locale }: PageTarget, html: string, cookies: readonly string[] = []): RenderedPage {
  return { html, status: 500, ...(cookies.length && { headers: { 'cache-control': 'no-store', 'set-cookie': [...cookies] } }), ...(locale && { lang: locale.locale, dir: getTextDirection(locale.locale) }) };
}

/**
 * Writes on the console why a page failed, with its path: the error alone may not tell which page threw it, or ran out of time.
 * Its query string is left out, as it may hold what only its visitor knows.
 *
 * @param request - The request of the page.
 * @param error - What failed.
 */
export function reportFailedPage(request: IncomingMessage, error: unknown): void {
  // The path apart from the message, where the console would read its `%c3` as a format, and lose the error
  console.error('@xaendar/common: the page %s failed, answered with a 500:', toLoggedPath(request.url!), error);
}

/**
 * Writes on the console why a page being streamed ended before its last part (see {@link reportFailedPage}).
 *
 * @param url - The URL of the page.
 * @param error - What failed.
 */
export function reportCutPage(url: string, error: unknown): void {
  console.error('@xaendar/common: the page %s ended without the parts still to come:', toLoggedPath(url), error);
}

/**
 * Gives the path of a page the console names, without its query string.
 *
 * @param url - The URL of the page.
 * @returns The path.
 */
function toLoggedPath(url: string): string {
  return toSameOriginPath(url).replace(/\?.*/, '');
}

/**
 * Sends a page, with the headers its routes give: a redirect with its status and its `Location`, any other page with its status,
 * 200 by default, its HTML in place of the outlet of the template and its head in place of the one of the template, or the document
 * `xd prerender` wrote. The parts of a page `renderToStream` renders follow it. The document is made before the headers are sent, so
 * that an error it throws leaves the response to the page of a failure. No body follows the headers for a `HEAD` request or a
 * status without one (204, 304): Node drops it, or throws on a server made with `rejectNonStandardBodyWrites`.
 *
 * @param response - The response.
 * @param target - How the page is answered.
 * @param page - The page.
 * @param document - The document of a page `xd prerender` wrote, sent as it is.
 */
function sendPage(response: ServerResponse, { template, vary }: PageTarget, page: RenderedPage, document?: string): void {
  if (isRedirectPage(page)) {
    response.writeHead(page.status!, { ...headersBut(page, 'location', vary), Location: page.location }).end();
    return;
  }

  const body = document ?? (page.stream ? streamPageTemplate(template, OUTLET, page) : fillPageTemplate(template, OUTLET, page));
  const status = page.status ?? 200;
  try {
    response.writeHead(status, { ...headersBut(page, 'content-type', vary), 'Content-Type': 'text/html; charset=utf-8' });
  } catch (error) {
    typeof body === 'string' || cancelParts(body);
    throw error;
  }

  if (response.req.method === 'HEAD' || status < 200 || status === 204 || status === 304) {
    response.end();
    typeof body === 'string' || cancelParts(body);
    return;
  }

  if (typeof body === 'string') {
    response.end(body);
    return;
  }

  // The parts of the page follow it as they are ready. A visitor leaving, before the page came too, ends the rendering, and is no
  // error of the server
  const content = Readable.fromWeb(body as NodeReadableStream);
  pipeline(content, response).catch(() => content.destroy());
}

/**
 * Ends the parts of a page nobody will read, which would be rendered to the end otherwise: nothing else tells it to a page rendered
 * in a worker, or whose entry ignores the signal of its request. Does nothing for the ones a document reads already, which ends them.
 *
 * @param stream - The parts, if any, or the document they follow.
 */
function cancelParts(stream: ReadableStream | undefined): void {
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
