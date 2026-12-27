import type { ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { fillPageTemplate, isRedirectPage, type RenderedPage, streamPageTemplate } from '../../utils/rendered-page/rendered-page.util';
import { getTextDirection } from '../../utils/text-direction/text-direction.util';
import type { PageTarget } from '../types/destination.type';

/**
 * The comment of the template the HTML of a page takes the place of.
 */
export const OUTLET = '<!--xd-ssr-->';

/**
 * Answers a page, and the page of a failure when its document cannot be written (structured data JSON cannot hold, a number given
 * as the text of a meta) or when Node refuses its status or a header: a status out of range, a `Location` holding a line break, a
 * header `prerendered.json` holds.
 *
 * @param response - The response.
 * @param target - How the page is answered.
 * @param page - The page.
 * @param fallback - The HTML of the page of a failure.
 * @param document - The document of a page `xd prerender` wrote, sent as it is.
 */
export function answerPage(response: ServerResponse, target: PageTarget, page: RenderedPage, fallback: string, document?: string): void {
  try {
    sendPage(response, target, page, document);
  } catch (error) {
    console.error(error);
    // A server made with `rejectNonStandardBodyWrites` refuses the body of a 204 or of a HEAD request, whose headers are sent
    if (response.headersSent) {
      response.destroy();
      return;
    }

    // The status refused left its reason phrase on the response, and the headers before the refused one, which the 500 would be sent with
    response.statusMessage = '';
    response.getHeaderNames().forEach(name => response.removeHeader(name));
    sendPage(response, target, createFailedPage(target, fallback));
  }
}

/**
 * Gives the page answered when one cannot be: the root component without content, in the language asked for.
 *
 * @param target - How the page is answered.
 * @param html - The HTML of the root component.
 * @returns The page, a 500.
 */
export function createFailedPage({ locale }: PageTarget, html: string): RenderedPage {
  return { html, status: 500, ...(locale && { lang: locale.locale, dir: getTextDirection(locale.locale) }) };
}

/**
 * Sends a page, with the headers its routes give: a redirect with its status and its `Location`, any other page with its status,
 * 200 by default, its HTML in place of the outlet of the template and its head in place of the one of the template, or the document
 * `xd prerender` wrote. The parts of a page `renderToStream` renders follow it. The document is made before the headers are sent, so
 * that an error it throws leaves the response to the page of a failure.
 *
 * @param response - The response.
 * @param target - How the page is answered.
 * @param page - The page.
 * @param document - The document of a page `xd prerender` wrote, sent as it is.
 */
function sendPage(response: ServerResponse, { template, vary }: PageTarget, page: RenderedPage, document?: string): void {
  const varying = vary === undefined ? undefined : { Vary: vary };
  if (isRedirectPage(page)) {
    response.writeHead(page.status!, { ...headersBut(page, 'location'), ...varying, Location: page.location }).end();
    return;
  }

  const body = document ?? (page.stream ? streamPageTemplate(template, OUTLET, page) : fillPageTemplate(template, OUTLET, page));
  response.writeHead(page.status ?? 200, { ...headersBut(page, 'content-type'), ...varying, 'Content-Type': 'text/html; charset=utf-8' });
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
 * Gives the headers of a page without the one the server writes itself, whatever its case: a route or a guard naming it too
 * (`content-type`, `location`) would have Node send it twice.
 *
 * @param page - The page.
 * @param own - The name of the header the server writes, in lower case.
 * @returns The other headers.
 */
function headersBut(page: RenderedPage, own: string): Record<string, string | string[]> {
  return Object.fromEntries(Object.entries(page.headers ?? {}).filter(([name]) => name.toLowerCase() !== own));
}
