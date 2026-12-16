/**
 * A page a server renders: its HTML, with the status of the response, the URL it redirects to and its title, all
 * optional but the HTML. `render(url)` of the server entry of an application gives it, or its HTML alone, as a string.
 */
export type RenderedPage = {
  /**
   * The HTML of the page, written in place of the outlet of the template (`<!--xd-ssr-->`).
   */
  readonly html: string;
  /**
   * The status of the response, 200 when left out.
   */
  readonly status?: number;
  /**
   * The URL a redirection (a status from 300 to 399) goes to, sent as the `Location` header.
   */
  readonly location?: string;
  /**
   * The title of the page, written in place of the `<title>` of the template.
   */
  readonly title?: string;
};

/**
 * The title of a template, its first `<title>` element.
 */
const TITLE = /<title(?:\s[^>]*)?>[\s\S]*?<\/title\s*>/i;

/**
 * The end of the head of a template, before which a title is written when the template has none.
 */
const HEAD_END = /<\/head\s*>/i;

/**
 * Gives the page a server entry renders, from its result: a string is the HTML of a page answering 200.
 *
 * @param value - What `render(url)` gives: the page, or its HTML.
 * @returns The page.
 */
export function toRenderedPage(value: string | RenderedPage): RenderedPage {
  return typeof value === 'string' ? { html: value } : value;
}

/**
 * Tells whether a page redirects: its status is from 300 to 399 and it gives the URL to go to.
 *
 * @param page - The page.
 * @returns `true` when the response is a redirection to `page.location`.
 */
export function isRedirectPage(page: RenderedPage): page is RenderedPage & { readonly location: string } {
  return page.location !== undefined && page.status !== undefined && page.status >= 300 && page.status < 400;
}

/**
 * Writes a page into the template of the application: its title in place of the first `<title>` of the template (or
 * before the end of its head when it has none, left as it is without a head), then its HTML in place of the outlet.
 * The title is written first, so that a `<title>` of the page (the one of an SVG) is never taken for the one of the
 * document, and the HTML is inserted as it is, whatever `$` patterns it holds.
 *
 * @param template - The HTML of the template, `index.html` once built.
 * @param outlet - The comment the page is written in place of (`<!--xd-ssr-->`).
 * @param page - The page.
 * @returns The HTML of the document.
 */
export function fillPageTemplate(template: string, outlet: string, page: RenderedPage): string {
  let document = template;
  if (page.title !== undefined) {
    const title = `<title>${escapeText(page.title)}</title>`;
    if (TITLE.test(document)) {
      document = document.replace(TITLE, () => title);
    } else {
      document = document.replace(HEAD_END, end => `${title}${end}`);
    }
  }

  return document.replace(outlet, () => page.html);
}

/**
 * Writes the document a static host serves in place of a page redirecting, which has no response of its own: it goes
 * to the URL at once by a `refresh` meta element, tells the search engines the page to index by a canonical link, and
 * gives a link for the browsers going nowhere by themselves. It holds no script, so no Content Security Policy blocks
 * it.
 *
 * @param location - The URL to go to.
 * @returns The HTML of the document.
 */
export function writeRedirectPage(location: string): string {
  const url = escapeAttribute(location);
  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8">
    <meta http-equiv="refresh" content="0; url=${url}">
    <link rel="canonical" href="${url}">
    <meta name="robots" content="noindex">
    <title>Redirecting</title>
  </head>
  <body>
    <a href="${url}">${escapeText(location)}</a>
  </body>
</html>
`;
}

/**
 * Escapes a text for the content of an element.
 *
 * @param text - The text.
 * @returns The text, its `&`, `<` and `>` escaped.
 */
function escapeText(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

/**
 * Escapes a text for the value of an attribute between double quotes.
 *
 * @param text - The text.
 * @returns The text, its `&`, `"`, `<` and `>` escaped.
 */
function escapeAttribute(text: string): string {
  return escapeText(text).replaceAll('"', '&quot;');
}
