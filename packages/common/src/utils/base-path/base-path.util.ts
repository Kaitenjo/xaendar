import { scanElements } from '../html/scan-elements.util';

/**
 * Reads, from the template of an application, the path its pages are served below: the folder of its `<base href>`, which
 * `@xaendar/router` reads the paths of the routes from in the browser, `/` without one.
 *
 * The path of an absolute URL counts alone, and what follows the last slash is no folder, as for the browser.
 *
 * @param template - The HTML of the template, `index.html` once built.
 * @returns The path, encoded as the one of a request, starting and ending with a slash.
 *
 * @example
 * ```ts
 * getBasePath('<head><base href="/shop/"></head>'); // '/shop/'
 * getBasePath('<head></head>');                     // '/'
 * ```
 */
export function getBasePath(template: string): string {
  const base = scanElements(template, { scripting: true }).find(({ name, attributes }) => name === 'base' && attributes.has('href'));
  const url = base && URL.parse(base.attributes.get('href')!.value.replaceAll('&amp;', '&'), 'http://localhost');
  // A URL that cannot be parsed, or without folders (data:), is no base for the browser
  return /^\/(?:.*\/)?/.exec(url?.pathname ?? '')?.[0] ?? '/';
}

/**
 * Gives where the folder an application is served below leads when asked for without its slash: to the one with it, the page of `/`,
 * which both servers answer with a 308.
 *
 * @param pathname - The path of the request.
 * @param search - Its query string, kept.
 * @param base - The path the application is served below, with its slashes.
 * @returns The URL to redirect to, `undefined` for any other path.
 */
export function getBaseRedirect(pathname: string, search: string, base: string): string | undefined {
  return `${pathname}/` === base ? `${base}${search}` : undefined;
}
