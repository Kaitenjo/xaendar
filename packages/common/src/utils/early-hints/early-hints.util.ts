import { scanElements, type ScannedElement } from '../html/scan-elements.util';

/**
 * The URLs an answer sent before the page can name: the browser resolves them against the URL of the request, never
 * against the `<base href>` of the page.
 */
const ABSOLUTE_URL = /^(?:\/|https?:)/i;

/**
 * Characters which would end the URL of a `Link` header, or the header, and the ones a header cannot carry, out of
 * ASCII: written encoded, as the browser asks for them.
 */
const UNSAFE_CHARACTERS = /[<>]|[^\x21-\x7e]+/gu;

/**
 * Reads, from the template of an application, the files every page of it loads, as the `Link` headers of an answer
 * `103 Early Hints`: sent as the request arrives, it lets the browser load the scripts and the styles while the server
 * still renders the page.
 *
 * They are its style sheets, its module scripts and what it preloads (`preload`, `modulepreload`), in their order, the
 * ones with a relative URL left out. The template is the same for every request: read them once, as the server starts.
 *
 * Opt in: a client of HTTP/1.1, and some proxies, take an answer before the page badly. Browsers ask for a page with
 * `Sec-Fetch-Mode: navigate`, and read the hints over HTTP/2 and HTTP/3 only.
 *
 * @param template - The HTML of the template, `index.html` once built.
 * @returns The values of the `Link` headers, empty for a template loading nothing.
 *
 * @example
 * ```ts
 * const hints = getEarlyHints(template);
 * // Behind a proxy speaking HTTP/2 with the browser, which passes the answers 103 on
 * if (hints.length && request.headers['sec-fetch-mode'] === 'navigate') {
 *   response.writeEarlyHints({ link: hints });
 * }
 * ```
 */
export function getEarlyHints(template: string): string[] {
  const hints = new Set<string>();
  for (const { name, attributes } of scanElements(template, { scripting: true })) {
    const url = attributes.get(name === 'script' ? 'src' : 'href')?.value.trim();
    const preload = url && ABSOLUTE_URL.test(url) ? readPreload(name, attributes) : undefined;
    if (preload) {
      const crossorigin = attributes.get('crossorigin');
      const credentials = crossorigin?.value.trim().toLowerCase() === 'use-credentials';
      hints.add(`<${url!.replaceAll('&amp;', '&').replace(UNSAFE_CHARACTERS, encodeURIComponent)}>; ${preload}${crossorigin ? `; crossorigin${credentials ? '=use-credentials' : ''}` : ''}`);
    }
  }

  return [...hints];
}

/**
 * Reads how the browser preloads what an element of the head loads.
 *
 * @param name - The name of the element.
 * @param attributes - Its attributes.
 * @returns The parameters of the `Link` header, `undefined` for an element loading nothing a hint is worth for.
 */
function readPreload(name: string, attributes: ScannedElement['attributes']): string | undefined {
  if (name === 'script') {
    return attributes.get('type')?.value.trim().toLowerCase() === 'module' ? 'rel=modulepreload' : undefined;
  }

  if (name !== 'link') {
    return undefined;
  }

  const rel = attributes.get('rel')?.value.trim().toLowerCase();
  if (rel === 'modulepreload') {
    return 'rel=modulepreload';
  }

  // A sheet for other media (print) is not urgent, nor sure to apply
  if (rel === 'stylesheet') {
    return attributes.has('media') ? undefined : 'rel=preload; as=style';
  }

  const as = attributes.get('as')?.value.trim().toLowerCase();
  return rel === 'preload' && as && /^[a-z]+$/.test(as) && !attributes.has('media') && !attributes.has('imagesrcset') ? `rel=preload; as=${as}` : undefined;
}
