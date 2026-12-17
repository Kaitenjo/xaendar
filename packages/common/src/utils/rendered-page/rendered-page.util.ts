import { scanElements, type ScannedElement } from '../html/scan-elements.util';

/**
 * A `<link>` of the head of a page (see {@link RenderedPage}): it replaces the links of the template with the same
 * `rel` and `hreflang`.
 */
export type PageLink = {
  /**
   * Its relation, `canonical`, `alternate`…
   */
  readonly rel: string;
  /**
   * The URL it links to.
   */
  readonly href: string;
  /**
   * The language of the page it links to, for an `alternate` link.
   */
  readonly hreflang?: string;
};

/**
 * A `<meta>` of the head of a page (see {@link RenderedPage}), named by `name` (`description`) or by `property` (the
 * `og:` ones of Open Graph): it replaces the metas of the template with the same name or property.
 */
export type PageMeta = {
  /**
   * Its name, for a meta such as `description`.
   */
  readonly name?: string;
  /**
   * Its property, for a meta such as `og:title`.
   */
  readonly property?: string;
  /**
   * Its value.
   */
  readonly content: string;
};

/**
 * A page a server renders: its HTML, with the status of the response, the URL it redirects to, its title, its language
 * and the links and metas of its head, all optional but the HTML. `render(url)` of the server entry of an application
 * gives it, or its HTML alone, as a string.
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
  /**
   * The language of the page, written as the `lang` of the `<html>` of the template.
   */
  readonly lang?: string;
  /**
   * The links of the head of the page, each one in place of the links of the template with the same `rel` and
   * `hreflang`, else before the end of its head.
   */
  readonly links?: readonly PageLink[];
  /**
   * The metas of the head of the page, each one in place of the metas of the template with the same `name` or
   * `property`, else before the end of its head.
   */
  readonly meta?: readonly PageMeta[];
};

/**
 * A change of the template: the text from `start` to `end` replaced by `text`.
 */
type Edit = {
  readonly start: number;
  readonly end: number;
  readonly text: string;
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
 * before the end of its head when it has none, left as it is without a head), its language as the `lang` of the
 * `<html>`, its links and metas in place of the ones of the template with the same keys (`rel` and `hreflang`, `name`,
 * `property`) or before the end of its head, then its HTML in place of the outlet. The head is written first, so that
 * an element of the page (the `<title>` of an SVG) is never taken for one of the document, its elements are read as the
 * HTML parser reads them (see {@link scanElements}), and the HTML is inserted as it is, whatever `$` patterns it holds.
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

  if (page.lang !== undefined || page.links?.length || page.meta?.length) {
    document = writeHead(document, page);
  }

  return document.replace(outlet, () => page.html);
}

/**
 * Writes the language, the links and the metas of a page into a template (see {@link fillPageTemplate}): the elements
 * of its head are the ones before its `<body>`. Each link or meta of the page takes the place of the first element of
 * the template with its key not taken yet, the others with that key being removed; the ones left are written before
 * `</head>`, or nowhere without a head.
 *
 * @param template - The template.
 * @param page - The page.
 * @returns The template with the head of the page.
 */
function writeHead(template: string, page: RenderedPage): string {
  const elements = scanElements(template);
  const body = elements.findIndex(element => element.name === 'body');
  const head = body === -1 ? elements : elements.slice(0, body);
  const edits = new Array<Edit>();
  const html = head.find(element => element.name === 'html');
  if (page.lang !== undefined && html) {
    const lang = `lang="${escapeAttribute(page.lang)}"`;
    const current = html.attributes.get('lang');
    edits.push(current ? { start: current.start, end: current.end, text: lang } : { start: html.start + '<html'.length, end: html.start + '<html'.length, text: ` ${lang}` });
  }

  const added = new Array<string>();
  const claimed = new Set<string>();
  const write = (key: string, tag: string, keyOf: (element: ScannedElement) => string | undefined): void => {
    const matching = head.filter(element => keyOf(element) === key);
    if (claimed.has(key) || !matching.length) {
      added.push(tag);
      return;
    }

    claimed.add(key);
    matching.forEach((element, index) => edits.push({ start: element.start, end: element.end, text: index ? '' : tag }));
  };

  for (const link of page.links ?? []) {
    const tag = `<link rel="${escapeAttribute(link.rel)}" href="${escapeAttribute(link.href)}"${link.hreflang === undefined ? '' : ` hreflang="${escapeAttribute(link.hreflang)}"`}>`;
    write(`link ${linkKey(link.rel, link.hreflang)}`, tag, element => element.name === 'link' && element.attributes.has('rel')
      ? `link ${linkKey(element.attributes.get('rel')!.value, element.attributes.get('hreflang')?.value)}`
      : undefined);
  }

  for (const meta of page.meta ?? []) {
    const named = meta.name === undefined ? `property="${escapeAttribute(meta.property ?? '')}"` : `name="${escapeAttribute(meta.name)}"`;
    // A meta of the page has a name or a property, `''` when it gives neither
    write(metaKey(meta.name, meta.property ?? '')!, `<meta ${named} content="${escapeAttribute(meta.content)}">`, element => element.name === 'meta'
      ? metaKey(element.attributes.get('name')?.value, element.attributes.get('property')?.value)
      : undefined);
  }

  let document = template;
  // From the end, so that each edit leaves the indexes of the ones before it as they are
  for (const { start, end, text } of edits.sort((a, b) => b.start - a.start)) {
    document = `${document.slice(0, start)}${text}${document.slice(end)}`;
  }

  return added.length ? document.replace(HEAD_END, end => `${added.join('')}${end}`) : document;
}

/**
 * The key of a link: its relation and its language, compared without case as the browser does.
 *
 * @param rel - Its `rel`.
 * @param hreflang - Its `hreflang`, if any.
 * @returns The key.
 */
function linkKey(rel: string, hreflang: string | undefined): string {
  return `${rel.trim().toLowerCase()} ${hreflang?.trim().toLowerCase() ?? ''}`;
}

/**
 * The key of a meta: its name, compared without case, else its property.
 *
 * @param name - Its `name`, if any.
 * @param property - Its `property`, if any.
 * @returns The key, `undefined` for a meta with neither (a `charset`, an `http-equiv`).
 */
function metaKey(name: string | undefined, property: string | undefined): string | undefined {
  if (name !== undefined) {
    return `meta name ${name.trim().toLowerCase()}`;
  }

  return property === undefined ? undefined : `meta property ${property.trim()}`;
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
