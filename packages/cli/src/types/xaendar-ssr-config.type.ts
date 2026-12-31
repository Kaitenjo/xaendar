/**
 * The rendering on the server of a project, as its `xaendar.json` declares it.
 */
export type XaendarSsrConfig = {
  /**
   * The module rendering a page on the server, exporting `render(url)`, `url` being the path of the request with its
   * query string, relative to the project and without extension (`src/entry-server`).
   */
  entry: string;
  /**
   * The routes `xd prerender` renders into HTML files, `['/']` by default; `true` for every page of the table the entry
   * exports as `routes` (the paths of its `:name` segments from the functions it exports as `prerenderParams`, by
   * pattern), and its `404.html` from a `**` route.
   */
  prerender?: string[] | true;
  /**
   * The origin of the site (`https://example.com`, no path: the folder it is served below is the one of its
   * `<base href>`): `xd prerender` then writes `sitemap.xml` into the build of the browser, listing the pages it wrote
   * but the redirects, the ones answering an error and the ones asking not to be indexed (`noindex` in their `robots`
   * meta or their `X-Robots-Tag` header). No sitemap is written without it.
   */
  sitemap?: string;
  /**
   * The public origin of the site (`https://example.com`: scheme and host, no path): the origin `withHead()` of
   * `@xaendar/router` gives the head of every page (canonical link, Open Graph), on the server and in the browser, in
   * place of the one of the request. A server behind a proxy only sees the address the proxy calls it with (`http://`,
   * often another host), and `xd prerender` has no request at all. Without it, the origin of the request.
   */
  origin?: string;
  /**
   * The format `xd prerender` writes the redirects of the prerendered routes in, for the host to answer them with
   * their status instead of a page sending there: `_redirects` (one `from to status` per line, after the rules the
   * build holds already, as Netlify and Cloudflare Pages read it) or `json` (`redirects.json`, an array of
   * `{ from, to, status }`). The page of a redirect is then not written. Without it, each is a page sending there.
   */
  redirects?: '_redirects' | 'json';
  /**
   * The `Content-Security-Policy` `xd prerender` writes into each page, as a `<meta http-equiv>` first in its `<head>`,
   * adding to `script-src` and `style-src` (and to `script-src-elem` and `style-src-elem` when it declares them) the
   * hashes of the inline `<script>` and `<style>` of the page (`"default-src 'self'; object-src 'none'"`). No policy is written without it.
   */
  csp?: string;
  /**
   * The folder the build of the server is written to, relative to the project. Defaults to `dist/server`.
   */
  outDir?: string;
  /**
   * Whether `xd build` and `xd prerender` find the static components, which they leave out of the bundle of the
   * browser: worth it in a multi-page application, not in a single-page one. Defaults to `false`.
   */
  staticComponents?: boolean;
};
