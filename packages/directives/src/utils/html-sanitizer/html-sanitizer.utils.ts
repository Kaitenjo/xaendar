import { SECURITY } from '@xaendar/internals';
import { HtmlSanitization } from '../../models/html-sanitization/html-sanitization.model';
import type { HtmlSanitizeResult } from '../../types/html-sanitize-result.type';
import type { HtmlSanitizerOptions } from '../../types/html-sanitizer-options.type';
import type { HtmlSanitizerPolicy } from '../../types/html-sanitizer-policy.type';
import { createAttributePolicy, createNamePolicy, isAllowedName } from '../html-name-policy/html-name-policy.utils';
import { describeUnsafeSanitizerOptions } from '../html-sanitizer-options/html-sanitizer-options.utils';
import { toAsciiLowerCase } from '../html-syntax/html-syntax.utils';

/**
 * The elements kept by default: the ones Angular keeps (`VALID_ELEMENTS` of its sanitizer), the text-level and block
 * elements, the lists, the tables and the media, but `dialog`: open, the browser shows it over what follows it, out of
 * the box of the element filled, so that the HTML of a user would cover the buttons of the application. No form, no SVG,
 * no MathML.
 */
const DEFAULT_ELEMENTS: ReadonlySet<string> = new Set([
  'a', 'abbr', 'acronym', 'address', 'area', 'article', 'aside', 'audio', 'b', 'bdi', 'bdo', 'big', 'blockquote', 'br',
  'caption', 'center', 'cite', 'code', 'col', 'colgroup', 'dd', 'del', 'details', 'dfn', 'dir', 'div', 'dl',
  'dt', 'em', 'figcaption', 'figure', 'font', 'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hgroup', 'hr', 'i',
  'img', 'ins', 'kbd', 'label', 'li', 'main', 'map', 'mark', 'menu', 'nav', 'ol', 'p', 'picture', 'pre', 'q', 'rp', 'rt',
  'ruby', 's', 'samp', 'section', 'small', 'source', 'span', 'strike', 'strong', 'sub', 'summary', 'sup', 'table',
  'tbody', 'td', 'tfoot', 'th', 'thead', 'time', 'tr', 'track', 'tt', 'u', 'ul', 'var', 'video', 'wbr'
]);

/**
 * The attributes kept by default: the ones Angular keeps (`URI_ATTRS` and `HTML_ATTRS` of its sanitizer), plus every
 * `aria-*` (see `DEFAULT_ATTRIBUTE_PREFIXES`). No `id` nor `name`, which could shadow the globals of the page (DOM
 * clobbering), no `style`, no `on*`.
 */
const DEFAULT_ATTRIBUTES: ReadonlySet<string> = new Set([
  'abbr', 'accesskey', 'align', 'alt', 'autoplay', 'axis', 'background', 'bgcolor', 'border', 'cellpadding',
  'cellspacing', 'cite', 'class', 'clear', 'color', 'cols', 'colspan', 'compact', 'controls', 'coords', 'datetime',
  'default', 'dir', 'download', 'face', 'headers', 'height', 'hidden', 'href', 'hreflang', 'hspace', 'ismap', 'itemprop',
  'itemscope', 'itemtype', 'kind', 'label', 'lang', 'language', 'longdesc', 'loop', 'media', 'muted', 'nohref', 'nowrap',
  'open', 'poster', 'preload', 'rel', 'rev', 'role', 'rows', 'rowspan', 'rules', 'scope', 'scrolling', 'shape', 'size',
  'sizes', 'span', 'src', 'srclang', 'srcset', 'start', 'summary', 'tabindex', 'target', 'title', 'translate', 'type',
  'usemap', 'valign', 'value', 'vspace', 'width', 'xlink:href'
]);

/**
 * The prefixes of the attributes kept by default: the ARIA attributes, which run no code.
 */
const DEFAULT_ATTRIBUTE_PREFIXES: readonly string[] = ['aria-'];

/**
 * The schemes the URLs may have by default.
 */
const DEFAULT_URL_SCHEMES: ReadonlySet<string> = new Set(['ftp', 'http', 'https', 'mailto', 'sms', 'tel']);

/**
 * The origins the resources loaded into the page can come from, as the security of the project asks (see
 * `HtmlSanitizerPolicy.trustedOrigins`): the same check as the URLs the templates bind to the attributes loading them.
 */
const TRUSTED_ORIGINS: readonly string[] | null = SECURITY.resourceUrls === 'off' ? null : SECURITY.trustedOrigins;

/**
 * What the sanitizer keeps without options.
 */
const DEFAULT_POLICY: HtmlSanitizerPolicy = {
  elements: createNamePolicy(DEFAULT_ELEMENTS, null, undefined, undefined),
  attributes: createAttributePolicy(DEFAULT_ATTRIBUTES, DEFAULT_ATTRIBUTE_PREFIXES, undefined, undefined),
  urlSchemes: DEFAULT_URL_SCHEMES,
  trustedOrigins: TRUSTED_ORIGINS
};

/**
 * What the sanitizer keeps with each object of options, joined with the options of the application, read from it the
 * first time it is used: emptied when the options of the application change.
 */
let policies = new WeakMap<HtmlSanitizerOptions, HtmlSanitizerPolicy>();

/**
 * The options of the sanitizer for the whole application, set by {@link setHtmlSanitizerOptions}: `undefined` when it
 * sets none.
 */
let applicationOptions: HtmlSanitizerOptions | undefined;

/**
 * What the sanitizer keeps where a use passes no options: the options of the application, or the default ones.
 */
let applicationPolicy: HtmlSanitizerPolicy = DEFAULT_POLICY;

/**
 * Sets the options of the sanitizer of `@@innerHtml` and `sanitizeHtml` for the whole application: what it keeps where
 * a use passes no options, and what the options of a use are joined with (their lists added to these lists, their
 * `urlSchemes` replacing these). Call it once, before the first HTML is sanitized, in the code the application runs
 * first (its entry, `main.ts`) and, with rendering on the server, in the code the server runs too, since each one has
 * its own: the HTML already rendered is not sanitized again.
 *
 * The options may not keep what always runs code: a `script`, a `base` or a `meta`, an event handler attribute (`on*`), a
 * `srcdoc`, a `javascript:` or `vbscript:` URL.
 *
 * @example
 * ```ts
 * setHtmlSanitizerOptions({ allowElements: ['iframe'], allowAttributes: ['iframe[src]', 'data-*'], removeAttributes: ['a[target]'] });
 * ```
 *
 * @param options - The options of the application, `undefined` to go back to the default ones.
 * @throws If the options keep what always runs code.
 */
export function setHtmlSanitizerOptions(options: HtmlSanitizerOptions | undefined): void {
  if (options) {
    assertSafeOptions(options);
  }

  applicationOptions = options;
  applicationPolicy = options ? createPolicy(options) : DEFAULT_POLICY;
  policies = new WeakMap();
}

/**
 * Sanitizes an HTML, as `@@innerHtml` does before rendering it: keeps only the elements and the attributes allowed,
 * and the URLs of an allowed scheme, and writes the result well formed, so that the browser reads it as it is written.
 * The equivalent of `sanitize(SecurityContext.HTML, html)` of the `DomSanitizer` of Angular, which works on the server
 * too, and can be configured.
 *
 * By default it keeps what Angular keeps, but `dialog`: the text-level and block elements, the lists, the tables and the
 * media, with their presentational attributes, `class`, `title`, `lang`, the URLs and `aria-*`; it removes the scripts,
 * the styles, the templates, the forms, the SVG, the comments, `id`, `name`, `style` and the event handlers. An element
 * removed leaves its content in its place, but a `script`, a `style`, a `template`, a `noscript`, an `iframe` or an
 * `object`, removed with theirs. A URL is kept when relative, of the schemes `http`, `https`, `mailto`, `tel`, `ftp` and
 * `sms`, or a `data:` URL of an image, an audio or a video, an SVG image only where the browser shows it (the `src` of an
 * `<img>`), never in a link: otherwise its attribute is removed, where Angular prefixes it with `unsafe:`. The URLs of a
 * `srcset`, which Angular does not check, are checked one by one.
 *
 * The options are read once for each object: create them once (a constant, a field), not at each call. They may not keep
 * what always runs code: a `script`, a `base` or a `meta`, an event handler attribute (`on*`), a `srcdoc`, a
 * `javascript:` or `vbscript:` URL; render such an HTML with `trustHtml`, or with a sanitizer of the application.
 *
 * The options of the application, set by {@link setHtmlSanitizerOptions}, apply to every HTML it sanitizes: the lists
 * of the options passed are added to their lists, their `urlSchemes` replace theirs.
 *
 * @example
 * ```ts
 * sanitizeHtml('<p onclick="steal()">Hi <script>steal()</script><b>there</b></p>');
 * // '<p>Hi <b>there</b></p>'
 * sanitizeHtml('<p style="color: red" data-id="1">Hi</p>', { allowAttributes: ['style', 'data-*'] });
 * // '<p style="color: red" data-id="1">Hi</p>'
 * ```
 *
 * The HTML stays in the element it is written into, on a page of the server too, where a `tr` would end the cell holding
 * it and an `li` its item: the parts of a table without their `table`, and the items without their list, are removed, their
 * content kept, unless `element` names the table, the row or the list they fill.
 *
 * @param html - The HTML to sanitize.
 * @param options - What to keep besides, or in place of, what is kept by default.
 * @param element - The name of the element the HTML is written into (`tbody`, `ul`), its `localName`: a `div` by default.
 * @returns The HTML sanitized.
 * @throws If the options keep what always runs code.
 */
export function sanitizeHtml(html: string, options?: HtmlSanitizerOptions, element?: string): string {
  return sanitizeHtmlWithReport(html, options, element).html;
}

/**
 * Sanitizes an HTML as {@link sanitizeHtml} does, reporting what it removed.
 *
 * @param html - The HTML to sanitize.
 * @param options - What to keep besides, or in place of, what is kept by default.
 * @param element - The name of the element the HTML is written into, a `div` by default.
 * @returns The HTML sanitized, and what was removed from it.
 * @throws If the options keep what always runs code.
 */
export function sanitizeHtmlWithReport(html: string, options?: HtmlSanitizerOptions, element = 'div'): HtmlSanitizeResult {
  return new HtmlSanitization(readPolicy(options), element).run(html);
}

/**
 * Tells whether the sanitizer keeps the elements of a name, where the element filled can hold them.
 *
 * @param name - The name, in lower case.
 * @param options - The options, `undefined` for the default ones.
 * @returns `true` when it keeps them.
 */
export function keepsElement(name: string, options: HtmlSanitizerOptions | undefined): boolean {
  return isAllowedName(readPolicy(options).elements, name);
}

/**
 * Reads what the sanitizer keeps with some options, once for each object of options.
 *
 * @param options - The options, `undefined` for the default ones.
 * @returns What the sanitizer keeps.
 * @throws If the options keep what always runs code (see {@link assertSafeOptions}).
 */
function readPolicy(options: HtmlSanitizerOptions | undefined): HtmlSanitizerPolicy {
  if (!options) {
    return applicationPolicy;
  }

  let policy = policies.get(options);
  if (!policy) {
    assertSafeOptions(options);
    policy = createPolicy(applicationOptions ? joinOptions(applicationOptions, options) : options);
    policies.set(options, policy);
  }

  return policy;
}

/**
 * Ensures the options keep nothing that always runs code, whatever the HTML (see `describeUnsafeSanitizerOptions`).
 *
 * @param options - The options.
 * @throws If the options keep what always runs code.
 */
function assertSafeOptions(options: HtmlSanitizerOptions): void {
  const unsafe = describeUnsafeSanitizerOptions(options);
  if (unsafe !== undefined) {
    throw new Error(`${unsafe}: render a trusted HTML with trustHtml(), or with a sanitizer of the application, instead`);
  }
}

/**
 * Creates what the sanitizer keeps with some options.
 *
 * @param options - The options, safe (see {@link assertSafeOptions}).
 * @returns What the sanitizer keeps.
 */
function createPolicy(options: HtmlSanitizerOptions): HtmlSanitizerPolicy {
  return {
    elements: createNamePolicy(DEFAULT_ELEMENTS, null, options.allowElements, options.removeElements),
    attributes: createAttributePolicy(DEFAULT_ATTRIBUTES, DEFAULT_ATTRIBUTE_PREFIXES, options.allowAttributes, options.removeAttributes),
    urlSchemes: options.urlSchemes ? new Set(options.urlSchemes.map(toAsciiLowerCase)) : DEFAULT_URL_SCHEMES,
    trustedOrigins: TRUSTED_ORIGINS
  };
}

/**
 * Joins the options of the application with the ones of a use: the lists of the use are added to the ones of the
 * application, its schemes replace the application's.
 *
 * @param application - The options of the application.
 * @param options - The options of the use.
 * @returns The options the use sanitizes with.
 */
function joinOptions(application: HtmlSanitizerOptions, options: HtmlSanitizerOptions): HtmlSanitizerOptions {
  return {
    allowElements: joinLists(application.allowElements, options.allowElements),
    allowAttributes: joinLists(application.allowAttributes, options.allowAttributes),
    removeElements: joinLists(application.removeElements, options.removeElements),
    removeAttributes: joinLists(application.removeAttributes, options.removeAttributes),
    urlSchemes: options.urlSchemes ?? application.urlSchemes
  };
}

/**
 * Joins two lists of names, either of them possibly missing.
 *
 * @param first - The first list.
 * @param second - The second list.
 * @returns Both lists in one, one of them as it is when the other is missing or empty.
 */
function joinLists(first: readonly string[] | undefined, second: readonly string[] | undefined): readonly string[] | undefined {
  if (!first?.length) {
    return second;
  }

  return second?.length ? first.concat(second) : first;
}
