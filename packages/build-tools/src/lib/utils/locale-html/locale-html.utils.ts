import { scanElements, type ScannedElement } from '@xaendar/common';

/**
 * What {@link writeLocaleHtml} writes into the page of a build in one locale.
 */
export type LocaleHtmlOptions = {
  /**
   * The language of the page, the `lang` of its `<html>`.
   */
  readonly lang: string;
  /**
   * The direction of its text, the `dir` of its `<html>`.
   */
  readonly dir: 'ltr' | 'rtl';
  /**
   * The path the page is served from (`/it/`), the `href` of its `<base>`, which `@xaendar/router` reads the paths of the
   * routes from. Without it the page keeps the `<base>` it has, if any.
   */
  readonly base?: string;
  /**
   * The URL of the module of the catalog of the page, which a build holding every locale loads with its scripts rather than
   * after them: a `<link rel="modulepreload">` written before the first module script of the page, else first in its `<head>`.
   */
  readonly preload?: string;
};

/**
 * A change of the page: the text from `start` to `end` replaced by `text`.
 */
type Edit = {
  readonly start: number;
  readonly end: number;
  readonly text: string;
};

/**
 * Escapes a text for the value of an attribute between double quotes.
 *
 * @param text - The text.
 * @returns The text, its `&`, `"`, `<` and `>` escaped.
 */
function escapeAttribute(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

/**
 * Writes an attribute on an element: in place of the one it has already (its value only is replaced, so that the quotes
 * and the spaces around it stay), else after its name.
 *
 * @param html - The page.
 * @param element - The element.
 * @param name - The name of the attribute, in lower case.
 * @param value - Its value.
 * @returns The change to make.
 */
function writeAttribute(html: string, element: ScannedElement, name: string, value: string): Edit {
  const current = element.attributes.get(name);
  if (current) {
    return { start: current.start, end: current.end, text: `${name}="${escapeAttribute(value)}"` };
  }

  const index = element.start + 1 + element.name.length;
  return { start: index, end: index, text: ` ${name}="${escapeAttribute(value)}"` };
}

/**
 * Writes the language, the direction and the base of the page of a build in one locale: the `lang` and `dir` of its
 * `<html>` (replacing the ones it has), and, when given, the `href` of its `<base>` (replacing it, else a `<base>` written
 * first in its `<head>`), then the preload of the catalog. The elements are read as the HTML parser reads their start tags (see `scanElements`), so a
 * comment or a script mentioning them is never taken for one; the rest of the page is left as it is.
 *
 * @example
 * writeLocaleHtml('<html lang="en"><head></head></html>', { lang: 'it', dir: 'ltr', base: '/it/' });
 * // '<html lang="it" dir="ltr"><head><base href="/it/"></head></html>'
 *
 * @param html - The page, the `index.html` of the application.
 * @param options - The language, the direction, the base and the preload.
 * @returns The page. A page with no `<html>` has neither `lang` nor `dir`, one with neither `<head>` nor `<base>` no base.
 */
export function writeLocaleHtml(html: string, options: LocaleHtmlOptions): string {
  const elements = scanElements(html);
  const edits = new Array<Edit>();
  const root = elements.find(element => element.name === 'html');
  if (root) {
    edits.push(writeAttribute(html, root, 'lang', options.lang), writeAttribute(html, root, 'dir', options.dir));
  }

  if (options.base !== undefined) {
    const base = elements.find(element => element.name === 'base');
    const head = elements.find(element => element.name === 'head');
    if (base) {
      edits.push(writeAttribute(html, base, 'href', options.base));
    } else if (head) {
      edits.push({ start: head.end, end: head.end, text: `<base href="${escapeAttribute(options.base)}">` });
    }
  }

  if (options.preload !== undefined) {
    const script = elements.find(element => element.name === 'script' && element.attributes.get('type')?.value === 'module');
    const index = script ? script.start : elements.find(element => element.name === 'head')?.end;
    if (index !== undefined) {
      edits.push({ start: index, end: index, text: `<link rel="modulepreload" crossorigin href="${escapeAttribute(options.preload)}">` });
    }
  }

  // From the end, so that each change leaves the indexes of the ones before it as they are; two insertions at one index keep their order
  let page = html;
  const ordered = edits.map((edit, index) => ({ edit, index })).sort((a, b) => b.edit.start - a.edit.start || b.index - a.index);
  for (let i = 0; i < ordered.length; i++) {
    const { start, end, text } = ordered[i].edit;
    page = `${page.slice(0, start)}${text}${page.slice(end)}`;
  }

  return page;
}
