/**
 * The options of the plugin `pwa`.
 */
export type PwaOptions = {
  /**
   * What the service worker answers a page with:
   *
   * - `shell`, the default: the pages of the build, for an application rendered in the browser. Each URL opens its own (`about.html` for
   *   `/about`), else the `index.html` of the closest folder, without the network too;
   * - `network`: what the server answers, for pages rendered on the server or written at build time. They are never stored,
   *   since they may hold the data of a user; without the network, the page of `offline` is shown. It is the one for a server or a
   *   CDN changing the `index.html` of the build too (a nonce, a script, the name of the user): the worker installs only with the
   *   files of the build.
   *
   * A build with no `index.html` is always `network`.
   */
  readonly pages?: 'shell' | 'network';
  /**
   * The page shown when the server cannot be reached, with `pages: 'network'`: a file of the build (`offline.html`, in the public
   * folder). Without it the browser shows its own.
   */
  readonly offline?: string;
  /**
   * The paths the server answers itself, with `pages: 'shell'`: a logout, the callback of an identity provider, a file it
   * writes. Written from the root of the application, matched whole: `*` or `:name` for one segment, `**` for any number.
   */
  readonly serverPaths?: readonly string[];
  /**
   * The files of the build left out of the ones downloaded in advance, which then need the network: `images/**`, a `config.json`
   * written again at each deploy, as `serverPaths` are written. A page among them is the server's, with the paths below its folder which have no page of their own.
   */
  readonly exclude?: readonly string[];
  /**
   * The files of the build downloaded in advance besides the types of file a page is made of, whatever theirs, written as `exclude`,
   * which wins over it: `models/**` for the files of a folder, `**\/*.pdf` for the ones of a type in any folder. Audio and video then
   * play offline too. The names without an extension in the root (`_headers`) and what starts with a dot are never stored, nor are the
   * pages of a server.
   */
  readonly include?: readonly string[];
  /**
   * The files of the build stored the first time a page asks for them rather than in advance, whatever their type, written as `exclude`,
   * which wins over it, as it does over `include`: the images of a catalogue, the pages of a manual. A new version keeps the ones stored,
   * and downloads again the ones which changed. What the first visit loads before the service worker starts is stored the next time, and
   * a request with a query never is. Not for what `<audio>` and `<video>` play, asked for in parts (`include` is), nor for the scripts
   * and stylesheets the application starts with, whose names change: it would not open offline after a new version.
   */
  readonly lazy?: readonly string[];
  /**
   * A module added to the service worker, for what it does not do: push notifications, the answers of an API stored. Relative to
   * the root of Vite. Defaults to `service-worker.ts` (or `.js`), there or in its `src`, when there is one. Its `fetch` listeners run
   * first: a request they answer is theirs.
   */
  readonly worker?: string;
  /**
   * The web app manifest, in the public folder, which the pages link and the build checks: `manifest.webmanifest` by default, `false`
   * for a project linking its own.
   */
  readonly manifest?: string | false;
  /**
   * The name of the service worker in the root of the build, never in a folder: `service-worker.js` by default. Never change it once released, since the browsers
   * look for new versions at the URL they know.
   */
  readonly file?: string;
  /**
   * Whether the build writes a service worker which removes itself and what it stored, for an application giving it up. Taking the
   * plugin away is not enough: the browsers keep the worker they have.
   */
  readonly remove?: boolean;
};
