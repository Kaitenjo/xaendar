import { scanElements, type ScannedElement } from '../html/scan-elements.util';

/**
 * A `<link>` of the head of a page (see {@link RenderedPage}): it replaces the links of the template with the same
 * `rel` and `hreflang`, and the same `href` too for the relations a head holds several of (`preload`, `modulepreload`,
 * `prefetch`, `preconnect`, `dns-prefetch`, `stylesheet`).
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
  /**
   * What a `preload` loads: `font`, `image`, `style`, `script`, `fetch`…
   */
  readonly as?: string;
  /**
   * The MIME type of what it links to (`font/woff2`, `image/svg+xml`, `application/rss+xml`).
   */
  readonly type?: string;
  /**
   * The media query it applies to.
   */
  readonly media?: string;
  /**
   * The sizes of an icon (`32x32`, `any`).
   */
  readonly sizes?: string;
  /**
   * How the request is made across origins: `anonymous` (a font is always loaded so), `use-credentials`.
   */
  readonly crossorigin?: string;
  /**
   * The priority of the request: `high`, `low`, `auto`.
   */
  readonly fetchpriority?: string;
  /**
   * The sources of an image preloaded, as the `srcset` of its `<img>`.
   */
  readonly imagesrcset?: string;
  /**
   * The sizes of an image preloaded, as the `sizes` of its `<img>`.
   */
  readonly imagesizes?: string;
  /**
   * The hash the resource must have.
   */
  readonly integrity?: string;
  /**
   * The referrer sent with the request.
   */
  readonly referrerpolicy?: string;
  /**
   * The title of an alternate (a feed, a style sheet).
   */
  readonly title?: string;
};

/**
 * The attributes of a {@link PageLink}, in the order they are written.
 */
const LINK_ATTRIBUTES = ['rel', 'href', 'hreflang', 'as', 'type', 'media', 'sizes', 'crossorigin', 'fetchpriority', 'imagesrcset', 'imagesizes', 'integrity', 'referrerpolicy', 'title'] as const;

/**
 * The relations a head holds several links of, told apart by their `href`.
 */
const REPEATED_RELS = new Set(['preload', 'modulepreload', 'prefetch', 'preconnect', 'dns-prefetch', 'stylesheet']);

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
 * gives it, or its HTML alone, as a string. What its head holds may come from data the types say nothing of: a `null`
 * there is as leaving the title, the language or the attribute out, and the link without `href` or the meta without
 * `content` with it.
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
   * Headers of the response, by name: the server answering the page sends them, and `xd prerender` records them,
   * without `Set-Cookie`, for the server of the application. A header sent several times is an array, one value each
   * (`Set-Cookie`).
   */
  readonly headers?: Readonly<Record<string, string | string[]>>;
  /**
   * The title of the page, written in place of the `<title>` of the template.
   */
  readonly title?: string;
  /**
   * The language of the page, written as the `lang` of the `<html>` of the template.
   */
  readonly lang?: string;
  /**
   * The direction of the text of the page, written as the `dir` of the `<html>` of the template.
   */
  readonly dir?: string;
  /**
   * The attributes of the `<html>` of the template the page sets, by name (`data-theme`, `class`): each one takes the place of the
   * one the template holds, `class` too, whose names are not added up. `undefined` leaves it as it is, and `''` writes an
   * attribute without value. `lang` and `dir` of the page win over the ones given here.
   */
  readonly htmlAttributes?: Readonly<Record<string, string | undefined>>;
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
  /**
   * The structured data of the page (JSON-LD): each value is written as a `<script type="application/ld+json">`, in
   * place of the ones of the head of the template, else before the end of its head.
   */
  readonly jsonLd?: readonly unknown[];
  /**
   * The parts of the page following its HTML, for one `renderToStream` of `@xaendar/ssr` renders: written after it, in
   * the same response, as they come (see {@link streamPageTemplate}). A server leaving them out serves a page whose browser
   * loads what is missing; it must then cancel the stream.
   */
  readonly stream?: ReadableStream<string>;
};

/**
 * What the name of an attribute cannot hold: it would end it, and write another one. The characters `setAttribute` refuses, as
 * the server DOM of `@xaendar/ssr` does.
 */
const INVALID_NAME = /[\t\n\f\r \0/=>]/;

/**
 * The type of a script holding JSON-LD.
 */
const JSON_LD = 'application/ld+json';

/**
 * The attributes of a module script its preload holds too: the browser loads it again when they differ.
 */
const PRELOAD_ATTRIBUTES = ['crossorigin', 'integrity', 'nonce', 'referrerpolicy'] as const;

/**
 * A change of the template: the text from `start` to `end` replaced by `text`.
 */
type Edit = {
  readonly start: number;
  readonly end: number;
  readonly text: string;
};

/**
 * The elements a browser reads into the head of a page without `</head>`, with the ones around it: the first other one
 * opens the body.
 */
const HEAD_ELEMENTS = new Set(['!doctype', 'html', 'head', 'base', 'link', 'meta', 'noscript', 'script', 'style', 'title']);

/**
 * The end tag of the head, at the index it is looked for: `</head` followed by whitespace, `/` or `>`.
 */
const HEAD_END_TAG = /<\/head[\s/>]/iy;

/**
 * The end tag of the body, at the index it is looked for.
 */
const BODY_END_TAG = /<\/body[\s/>]/iy;

/**
 * The head of a template.
 */
type TemplateHead = {
  /**
   * Its elements, with the doctype and the `<html>`.
   */
  readonly head: readonly ScannedElement[];
  /**
   * The index of its end.
   */
  readonly end: number;
};

/**
 * A template read for {@link fillPageTemplate}.
 */
type PageTemplate = TemplateHead & {
  /**
   * The outlet it was read with.
   */
  readonly outlet: string;
  /**
   * What comes before the outlet, which the indexes of the head refer to.
   */
  readonly start: string;
  /**
   * What comes after the outlet.
   */
  readonly rest: string;
};

/**
 * A template read for {@link streamPageTemplate}, its module scripts taken out of it.
 */
type StreamTemplate = {
  /**
   * The template up to the end of its body, each script giving its place to the preload of its URL, if it has one.
   */
  readonly start: string;
  /**
   * The rest of the template.
   */
  readonly rest: string;
  /**
   * The scripts, `async`.
   */
  readonly scripts: string;
};

/**
 * The most templates kept once read: a server has one, or one for each language, but a server writing a nonce into the
 * template, or the dev server, may give another one at every page.
 */
const MAX_TEMPLATES = 32;

/**
 * The templates {@link fillPageTemplate} read, by their text: a server fills the same one for every page.
 */
const PAGE_TEMPLATES = /* @__PURE__ */ new Map<string, PageTemplate>();

/**
 * The templates {@link streamPageTemplate} read, by their text.
 */
const STREAM_TEMPLATES = /* @__PURE__ */ new Map<string, StreamTemplate>();

/**
 * Gives the page a server entry renders, from its result: a string is the HTML of a page answering 200.
 *
 * @param value - What `render(url)` gives: the page, or its HTML.
 * @returns The page.
 * @throws An `Error` for anything else, such as the `undefined` of an entry missing a `return`: no server could answer with it.
 */
export function toRenderedPage(value: string | RenderedPage): RenderedPage {
  const page = typeof value === 'string' ? { html: value } : value;
  // An entry without types may give anything
  if (typeof (page as RenderedPage | null | undefined)?.html !== 'string') {
    throw new Error('render(url) gave no page: return its HTML, or what renderPage() or renderToStream() of @xaendar/ssr resolves to');
  }

  return page;
}

/**
 * Makes the `Request` of the Fetch API a server gives `renderPage` (its `request` option) from the request of Node it
 * answers: the URL rendered on the host the client names (`localhost` without a valid one) and its headers, a
 * repeated one with each of its values. The guards and the preloads of `@xaendar/router` then read its cookies and
 * its headers. It has no body: a page is rendered for a `GET`. Over HTTP/2 the host is read from `:authority`, which
 * replaces `host`, and the scheme from `:scheme`; over HTTPS with HTTP/1.1 the server tells it (`secure`).
 *
 * @param url - The path of the page with its query, as `toSameOriginPath` gives it.
 * @param headers - The headers of the request, as `IncomingMessage.headers` of Node holds them.
 * @param secure - Whether the request came over TLS (`request.socket.encrypted` of Node), by default as its `:scheme`
 *   says.
 * @param signal - Aborts the request once its visitor leaves, which `renderPage` then gives up on, with the requests of
 *   the page.
 * @returns The request.
 *
 * @example
 * ```ts
 * const url = toSameOriginPath(request.url ?? '/');
 * const page = await render(url, toPageRequest(url, request.headers));
 * ```
 */
export function toPageRequest(url: string, headers: Readonly<Record<string, string | readonly string[] | undefined>>, secure: boolean = headers[':scheme'] === 'https', signal?: AbortSignal): Request {
  const list = new Headers();
  for (const name of Object.keys(headers)) {
    const value = headers[name];
    // The pseudo-headers of HTTP/2 (`:path`) are no header of a request
    if (value !== undefined && !name.startsWith(':')) {
      for (const one of typeof value === 'string' ? [value] : value) {
        list.append(name, one);
      }
    }
  }

  // The host is the one the client names, read as a host only: never what gives the URL another path
  const authority = headers[':authority'];
  const scheme = secure ? 'https' : 'http';
  const origin = URL.parse(`${scheme}://${list.get('host') ?? (typeof authority === 'string' ? authority : '')}`)?.origin ?? `${scheme}://localhost`;
  return new Request(new URL(url, origin), { headers: list, signal });
}

/**
 * Tells whether a page redirects: its status is from 300 to 399 and it gives the URL to go to.
 *
 * @template Page - The type of the page.
 * @param page - The page.
 * @returns `true` when the response is a redirection to `page.location`.
 */
export function isRedirectPage<Page extends Pick<RenderedPage, 'location' | 'status'>>(page: Page): page is Page & { readonly location: string } {
  return page.location !== undefined && page.status !== undefined && page.status >= 300 && page.status < 400;
}

/**
 * Writes a page into the template of the application: its title in place of the first `<title>` of the template (or at
 * the end of its head when it has none), its language and its attributes on the `<html>`, its links and metas in place of the
 * ones of the template with the same keys (`rel` and `hreflang`, `name`, `property`) or at the end of its head, which is
 * after its last element when the template leaves out `</head>`, and its HTML in place of the outlet. The head is looked
 * for before the outlet, so that an element of the page (the `<title>` of an SVG) is never taken for one of the document,
 * its elements are read as the HTML parser reads them (see {@link scanElements}), and the HTML is inserted as it is,
 * whatever `$` patterns it holds. A template is read at its first page, and kept for the next ones. Throws when the
 * template holds no outlet, removed with its comments by an HTML minifier for example: the page would be written nowhere,
 * without notice. Throws for a name of `htmlAttributes` no attribute can have, too: a value is escaped, a name cannot be.
 *
 * @param template - The HTML of the template, `index.html` once built.
 * @param outlet - The comment the page is written in place of (`<!--xd-ssr-->`).
 * @param page - The page.
 * @returns The HTML of the document.
 */
export function fillPageTemplate(template: string, outlet: string, page: RenderedPage): string {
  const read = readPageTemplate(template, outlet);
  return `${writeHead(read, page)}${page.html}${read.rest}`;
}

/**
 * Writes a page `renderToStream` of `@xaendar/ssr` renders into the template of the application, as
 * {@link fillPageTemplate} does, followed by its parts as they are ready: a server sends the bytes it gives as they come.
 * The document is sent up to the end of its body, then each part, then the end of the document.
 *
 * A module script runs once the document is read to its end, which would be the last part: the ones of the template are
 * written after the page as `async` instead, their URLs preloaded from where they were, so that the application starts, and
 * hydrates the page, while the parts still come. They then run in the order they load: a script which must wait for the
 * whole document, or for another one, keeps its place with a `defer` attribute, which the browser ignores on a module.
 *
 * A page without parts is written at once, its template as it is.
 *
 * @param template - The HTML of the template, `index.html` once built.
 * @param outlet - The comment the page is written in place of (`<!--xd-ssr-->`).
 * @param page - The page.
 * @returns The bytes of the document, in UTF-8. Cancelled, as when the client leaves, it ends the rendering of the page.
 *
 * @example
 * ```ts
 * // Node, for a page that is no redirect (`isRedirectPage`): `Readable` of `node:stream`, `pipeline` of `node:stream/promises`
 * // and the type `ReadableStream` of `node:stream/web`
 * const body = Readable.fromWeb(streamPageTemplate(template, '<!--xd-ssr-->', page) as NodeReadableStream);
 * response.writeHead(page.status ?? 200, { ...page.headers, 'Content-Type': 'text/html; charset=utf-8' });
 * await pipeline(body, response);
 * ```
 *
 * @example
 * ```ts
 * // A server on the Fetch API. A header sent several times (`Set-Cookie`) is an array
 * const headers = new Headers(Object.entries(page.headers ?? {}).flatMap(([name, value]) => [value].flat().map((one): [string, string] => [name, one])));
 * if (isRedirectPage(page)) {
 *   headers.set('Location', page.location);
 *   return new Response(null, { status: page.status, headers });
 * }
 *
 * headers.set('Content-Type', 'text/html; charset=utf-8');
 * return new Response(streamPageTemplate(template, '<!--xd-ssr-->', page), { status: page.status, headers });
 * ```
 */
export function streamPageTemplate(template: string, outlet: string, page: RenderedPage): ReadableStream<Uint8Array<ArrayBuffer>> {
  const encoder = new TextEncoder();
  const { stream } = page;
  if (!stream) {
    return new ReadableStream({
      start: controller => {
        controller.enqueue(encoder.encode(fillPageTemplate(template, outlet, page)));
        controller.close();
      }
    });
  }

  const { start: opening, rest, scripts } = readStreamTemplate(template);
  // Before the parts are locked by their reader: a page that cannot be written leaves them to the server, to cancel
  const start = `${fillPageTemplate(opening, outlet, page)}${scripts}`;
  const reader = stream.getReader();
  return new ReadableStream({
    start: controller => controller.enqueue(encoder.encode(start)),
    pull: async controller => {
      const { done, value } = await reader.read();
      controller.enqueue(encoder.encode(done ? rest : value));
      done && controller.close();
    },
    cancel: reason => reader.cancel(reason)
  });
}

/**
 * Reads a template for {@link streamPageTemplate}, or gives it as it was read.
 *
 * @param template - The template.
 * @returns The template read.
 */
function readStreamTemplate(template: string): StreamTemplate {
  return STREAM_TEMPLATES.get(template) ?? keepTemplate(STREAM_TEMPLATES, template, takeModuleScripts(template));
}

/**
 * Takes the module scripts of a template out of it (see {@link streamPageTemplate}), but the ones holding `async`, which
 * already run as they load, and `defer`.
 *
 * @param template - The template.
 * @returns The template without them, and the scripts.
 */
function takeModuleScripts(template: string): StreamTemplate {
  const elements = scanElements(template, { scripting: true });
  const bodyEnd = findBodyEnd(template, elements);
  let document = '';
  let bodyLength = -1;
  let scripts = '';
  let from = 0;
  for (const { name, attributes, start, close } of elements) {
    if (name !== 'script' || attributes.get('type')?.value.trim().toLowerCase() !== 'module' || attributes.has('async') || attributes.has('defer')) {
      continue;
    }

    const preload = attributes.has('src')
      ? `<link rel="modulepreload" href="${attributes.get('src')!.value.replaceAll('"', '&quot;')}"${PRELOAD_ATTRIBUTES.map(attribute => attributes.has(attribute) ? ` ${template.slice(attributes.get(attribute)!.start, attributes.get(attribute)!.end)}` : '').join('')}>`
      : '';
    const tag = start + '<script'.length;
    if (bodyLength === -1 && start >= bodyEnd) {
      bodyLength = document.length + bodyEnd - from;
    }

    document += `${template.slice(from, start)}${preload}`;
    scripts += `<script async${template.slice(tag, close)}`;
    from = close;
  }

  const end = bodyLength === -1 ? document.length + bodyEnd - from : bodyLength;
  document += template.slice(from);
  return { start: document.slice(0, end), rest: document.slice(end), scripts };
}

/**
 * Finds the end of the body of a template: its last `</body>`, looked for between the elements only, as the one of the
 * head (see {@link readHead}).
 *
 * @param template - The template.
 * @param elements - Its elements.
 * @returns The index of `</body>`, the length of the template without one.
 */
function findBodyEnd(template: string, elements: readonly ScannedElement[]): number {
  for (let i = elements.length - 1; i >= -1; i--) {
    const found = findEndTag(BODY_END_TAG, template, elements[i]?.close ?? 0, elements[i + 1]?.start ?? template.length);
    if (found !== -1) {
      return found;
    }
  }

  return template.length;
}

/**
 * Writes the title, the language, the attributes, the links and the metas of a page into a template (see {@link fillPageTemplate}): the
 * elements of its head are the ones {@link readHead} gives. The title takes the place of the first `<title>`, each link
 * or meta the one of the first element of the template with its key not taken yet, the others with that key being
 * removed; the ones left are written at the end of the head, the title first.
 *
 * @param template - The template.
 * @param page - The page.
 * @returns What the template holds before the outlet, with the head of the page.
 * @throws An error for a name of `htmlAttributes` no attribute can have.
 */
function writeHead(template: PageTemplate, page: RenderedPage): string {
  const { head, end: headEnd } = template;
  const edits = new Array<Edit>();
  const html = head.find(element => element.name === 'html');
  let missing = '';
  for (const [name, value] of readHtmlAttributes(page)) {
    const attribute = ` ${name}="${escapeAttribute(value)}"`;
    const current = html?.attributes.get(name);
    current ? edits.push({ start: current.start, end: current.end, text: attribute.slice(1) }) : missing += attribute;
  }

  if (html && missing) {
    const start = html.start + '<html'.length;
    edits.push({ start, end: start, text: missing });
  }

  const added = new Array<string>();
  if (page.title != null) {
    const title = `<title>${escapeText(page.title)}</title>`;
    const current = head.find(element => element.name === 'title');
    current ? edits.push({ start: current.start, end: current.close, text: title }) : added.push(title);
  }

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
    if (link.href == null) {
      continue;
    }

    const tag = `<link${LINK_ATTRIBUTES.map(name => link[name] == null ? '' : ` ${name}="${escapeAttribute(link[name])}"`).join('')}>`;
    write(`link ${linkKey(link.rel, link.hreflang, link.href)}`, tag, element => element.name === 'link' && element.attributes.has('rel')
      ? `link ${linkKey(element.attributes.get('rel')!.value, element.attributes.get('hreflang')?.value, element.attributes.get('href')?.value)}`
      : undefined);
  }

  for (const meta of page.meta ?? []) {
    if (meta.content == null) {
      continue;
    }

    const named = meta.name == null ? `property="${escapeAttribute(meta.property ?? '')}"` : `name="${escapeAttribute(meta.name)}"`;
    // A meta of the page has a name or a property, `''` when it gives neither
    write(metaKey(meta.name, meta.property ?? '')!, `<meta ${named} content="${escapeAttribute(meta.content)}">`, element => element.name === 'meta'
      ? metaKey(element.attributes.get('name')?.value, element.attributes.get('property')?.value)
      : undefined);
  }

  if (page.jsonLd) {
    // the structured data of the template is the one of another page: all of it goes, its end tags included
    for (const element of head) {
      if (element.name === 'script' && element.attributes.get('type')?.value.trim().toLowerCase() === JSON_LD) {
        edits.push({ start: element.start, end: element.close, text: '' });
      }
    }

    for (const data of page.jsonLd) {
      // What JSON cannot write (undefined, a function) is left out; `<` written as an escape of JSON: no `</script>` nor `<!--` ends or hides the element
      const json: string | undefined = JSON.stringify(data);
      if (json !== undefined) {
        added.push(`<script type="${JSON_LD}">${json.replaceAll('<', '\\u003c')}</script>`);
      }
    }
  }

  if (added.length) {
    edits.push({ start: headEnd, end: headEnd, text: added.join('') });
  }

  let document = template.start;
  // From the end, so that each edit leaves the indexes of the ones before it as they are
  for (const { start, end, text } of edits.sort((a, b) => b.start - a.start)) {
    document = `${document.slice(0, start)}${text}${document.slice(end)}`;
  }

  return document;
}

/**
 * Gives the attributes a page sets on the `<html>` of its template, each name once: its `htmlAttributes`, then its `lang` and its
 * `dir`.
 *
 * @param page - The page.
 * @returns Their values, by name, in lower case as {@link scanElements} gives the ones of the template.
 * @throws An error for a name no attribute can have.
 */
function readHtmlAttributes({ dir, htmlAttributes, lang }: RenderedPage): Map<string, string> {
  const attributes = new Map<string, string>();
  for (const [name, value] of Object.entries({ ...htmlAttributes })) {
    if (!name || INVALID_NAME.test(name)) {
      throw new Error(`htmlAttributes of the page: "${name}" is not a valid attribute name`);
    }

    value != null && attributes.set(name.toLowerCase(), value);
  }

  lang != null && attributes.set('lang', lang);
  dir != null && attributes.set('dir', dir);
  return attributes;
}

/**
 * Reads a template for {@link fillPageTemplate}, or gives it as it was read.
 *
 * @param template - The template.
 * @param outlet - The comment the page is written in place of.
 * @returns The template read.
 * @throws An error when the template holds no outlet.
 */
function readPageTemplate(template: string, outlet: string): PageTemplate {
  const known = PAGE_TEMPLATES.get(template);
  if (known?.outlet === outlet) {
    return known;
  }

  const index = template.indexOf(outlet);
  if (index === -1) {
    throw new Error(`The template of the page holds no ${outlet}: write it where the page renders its root component, and keep the comments of the page if it is minified`);
  }

  // The page opens the body: a head without `</head>` ends before it, whatever element the template holds after it
  const start = template.slice(0, index);
  return keepTemplate(PAGE_TEMPLATES, template, { outlet, start, rest: template.slice(index + outlet.length), ...readHead(start) });
}

/**
 * Keeps a template once read, in place of the first of the ones kept when they are {@link MAX_TEMPLATES}.
 *
 * @template Template - What a template is read into.
 * @param templates - The templates kept.
 * @param template - The template.
 * @param read - The template read.
 * @returns The template read.
 */
function keepTemplate<Template>(templates: Map<string, Template>, template: string, read: Template): Template {
  if (templates.size >= MAX_TEMPLATES) {
    templates.delete(templates.keys().next().value!);
  }

  templates.set(template, read);
  return read;
}

/**
 * Reads the head of a template as a browser running scripts parses it (a `<noscript>` holding text, see
 * {@link scanElements}): its elements, the ones before its `</head>`, and the index of that end tag, looked for between
 * the elements only, never in a comment or in the text of a `<script>`. Without the end tag, which HTML lets a page
 * leave out, the head holds the elements before the first one of the body, and ends after the last of them.
 *
 * @param template - The template.
 * @returns The elements of the head, with the doctype and the `<html>`, and the index of its end.
 */
function readHead(template: string): TemplateHead {
  const elements = scanElements(template, { scripting: true });
  for (let i = 0; i < elements.length && elements[i].name !== 'body'; i++) {
    const found = findEndTag(HEAD_END_TAG, template, elements[i].close, elements[i + 1]?.start ?? template.length);
    if (found !== -1) {
      return { head: elements.slice(0, i + 1), end: found };
    }
  }

  const body = elements.findIndex(element => !HEAD_ELEMENTS.has(element.name));
  const head = body === -1 ? elements : elements.slice(0, body);
  const last = head[head.length - 1];
  return { head, end: last?.close ?? 0 };
}

/**
 * Looks for an end tag between two elements, where only text, comments and end tags lie.
 *
 * @param tag - The end tag, sticky.
 * @param template - The template.
 * @param from - The index after an element and its text.
 * @param to - The index of the next element.
 * @returns The index of the end tag, `-1` when there is none.
 */
function findEndTag(tag: RegExp, template: string, from: number, to: number): number {
  let index = from;
  while ((index = template.indexOf('<', index)) !== -1 && index < to) {
    if (template.startsWith('<!--', index)) {
      const close = template.indexOf('-->', index + 4);
      if (close === -1) {
        return -1;
      }

      index = close + 3;
      continue;
    }

    tag.lastIndex = index;
    if (tag.test(template)) {
      return index;
    }

    index++;
  }

  return -1;
}

/**
 * The key of a link: its relation and its language, compared without case as the browser does, and its URL for a
 * relation a head holds several links of (a `preload` per resource).
 *
 * @param rel - Its `rel`.
 * @param hreflang - Its `hreflang`, if any.
 * @param href - Its `href`, if any.
 * @returns The key.
 */
function linkKey(rel: string, hreflang: string | undefined, href: string | undefined): string {
  const relation = rel.trim().toLowerCase();
  return `${relation} ${hreflang?.trim().toLowerCase() ?? ''}${REPEATED_RELS.has(relation) ? ` ${href}` : ''}`;
}

/**
 * The key of a meta: its name, compared without case, else its property.
 *
 * @param name - Its `name`, if any.
 * @param property - Its `property`, if any.
 * @returns The key, `undefined` for a meta with neither (a `charset`, an `http-equiv`).
 */
function metaKey(name: string | undefined, property: string | undefined): string | undefined {
  if (name != null) {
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
