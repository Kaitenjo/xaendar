/**
 * A route the server answers with a redirect, for the host of the prerendered pages.
 */
export type PrerenderedRedirect = {
  /**
   * The path of the route, without query nor fragment.
   */
  readonly from: string;
  /**
   * Where it sends: the `location` of the page, a path of the application or another URL.
   */
  readonly to: string;
  /**
   * The status of the redirect, from 300 to 399.
   */
  readonly status: number;
};

/**
 * The formats of the redirects `xd prerender` writes for the host (`ssr.redirects` of `xaendar.json`), by the file
 * each is written into: `_redirects`, one `from to status` per line, as Netlify and Cloudflare Pages read it, or
 * `redirects.json`, an array of `{ from, to, status }` for the configuration of any other host.
 */
export const REDIRECT_FILES = { _redirects: '_redirects', json: 'redirects.json' } as const;

/**
 * Tells whether a value is a format of the redirects.
 *
 * @param value - The value of `ssr.redirects`.
 * @returns `true` for a key of {@link REDIRECT_FILES}.
 */
export function isRedirectFormat(value: unknown): value is keyof typeof REDIRECT_FILES {
  return typeof value === 'string' && Object.hasOwn(REDIRECT_FILES, value);
}

/**
 * Writes the sitemap of the prerendered pages, as the protocol of sitemaps.org.
 *
 * @param origin - The origin of the site (`https://example.com`).
 * @param paths - The paths of the pages, the folder the application is served below included, encoded as a URL writes them.
 * @returns The XML of `sitemap.xml`.
 */
export function writeSitemap(origin: string, paths: readonly string[]): string {
  const urls = paths.map(path => `  <url><loc>${escapeXml(origin + path)}</loc></url>\n`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}</urlset>\n`;
}

/**
 * Writes the redirects of the prerendered routes in a format the host reads.
 *
 * @param format - The format, a key of {@link REDIRECT_FILES}.
 * @param redirects - The redirects, none holding a space or a line break (see {@link findUnwritableRedirect}).
 * @param existing - What the file of the build holds already (the rules of the application, in its public folder),
 *   kept before the ones written in `_redirects`.
 * @returns The content of the file.
 */
export function writeRedirects(format: keyof typeof REDIRECT_FILES, redirects: readonly PrerenderedRedirect[], existing = ''): string {
  if (format === 'json') {
    return `${JSON.stringify(redirects, null, 2)}\n`;
  }

  const lines = redirects.map(({ from, to, status }) => `${from} ${to} ${status}\n`).join('');
  return existing && !existing.endsWith('\n') ? `${existing}\n${lines}` : existing + lines;
}

/**
 * Finds a redirect a line of `_redirects` cannot hold: a space or a line break, in a `location` written from data,
 * would end its field or begin a rule of its own, and a `*` or a segment starting with `:` in the path of its route
 * (a parameter taken from data) is read there as a pattern taking other paths.
 *
 * @param redirects - The redirects.
 * @returns The first one holding a space or a control character, or whose path reads as a pattern, `undefined`
 *   without any.
 */
export function findUnwritableRedirect(redirects: readonly PrerenderedRedirect[]): PrerenderedRedirect | undefined {
  // eslint-disable-next-line no-control-regex
  return redirects.find(({ from, to }) => /[\s\0-\x1f]/.test(from + to) || /\*|\/:/.test(from));
}

/**
 * Escapes a text for an XML element.
 *
 * @param text - The text.
 * @returns The text, its markup characters as entities.
 */
function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`);
}
