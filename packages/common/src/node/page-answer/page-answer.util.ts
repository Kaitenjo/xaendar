import type { ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { _setCookiesOf } from '../../utils/failed-page/failed-page.util';
import { cancelParts, createFailedPage, getPageHead, hasNoBody, reportFailedPage, toLoggedPath, writeDocument } from '../../utils/page-answer/page-answer.util';
import { isRedirectPage, type RenderedPage } from '../../utils/rendered-page/rendered-page.util';
import type { PageTarget } from '../types/destination.type';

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
    reportFailedPage(response.req.url!, error);
    cancelParts(page.stream);
    // The status refused left its reason phrase on the response, and the headers before the refused one, which the 500 would be sent with
    response.statusMessage = '';
    response.getHeaderNames().forEach(name => response.removeHeader(name));
    sendPage(response, target, createFailedPage(fallback, _setCookiesOf(page.headers), target.locale?.locale));
  }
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
 * Sends a page, with the headers its routes give: a redirect with its status and its `Location`, any other page with its status,
 * 200 by default, its HTML in place of the outlet of the template and its head in place of the one of the template, or the document
 * `xd prerender` wrote. The parts of a page `renderToStream` renders follow it. The document is made before the headers are sent, so
 * that an error it throws leaves the response to the page of a failure. No body follows the headers for a `HEAD` request or a
 * status without one (204, 205, 304): Node drops it, or throws on a server made with `rejectNonStandardBodyWrites`.
 *
 * @param response - The response.
 * @param target - How the page is answered.
 * @param page - The page.
 * @param document - The document of a page `xd prerender` wrote, sent as it is.
 */
function sendPage(response: ServerResponse, { template, vary }: PageTarget, page: RenderedPage, document?: string): void {
  const { status, headers } = getPageHead(page, vary);
  if (isRedirectPage(page)) {
    response.writeHead(status, headers).end();
    return;
  }

  const body = document ?? writeDocument(template, page);
  try {
    response.writeHead(status, headers);
  } catch (error) {
    typeof body === 'string' || cancelParts(body);
    throw error;
  }

  if (hasNoBody(response.req.method, status)) {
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
