import type { IncomingHttpHeaders } from 'node:http';
import type { RenderedPage } from '../../utils/rendered-page/rendered-page.util';
import type { PrerenderedPage } from './prerender-manifest.type';

/**
 * What the entry of a build holding every language renders a page with: its language and, when the URLs tell it, the path it is
 * below.
 */
export type RenderLocale = {
  readonly locale: string;
  readonly base?: string;
};

/**
 * Renders the page of a URL for the headers of its request, until the signal of a visitor leaving aborts. It rejects with the
 * error of the page, in a `FailedPage` when the page had set cookies.
 */
export type PageRenderer = (url: string, headers: IncomingHttpHeaders, left: AbortSignal, locale?: RenderLocale) => Promise<string | RenderedPage>;

/**
 * A build of the browser with the entry rendering its pages.
 */
export type Site = {
  /**
   * The path the files of the build are served below, with its slashes: `/`, or `/it/`.
   */
  readonly prefix: string;
  /**
   * The folder of the build of the browser.
   */
  readonly clientDir: string;
  /**
   * The templates of the pages, never served whatever the name reading them.
   */
  readonly templates: readonly Buffer[];
  /**
   * The keys (see `toFileKey`) of the files never served by their name: the `index.html` of the pages, whether the template or the
   * page `xd prerender` wrote in its place, and the other files it wrote.
   */
  readonly hiddenFiles: ReadonlySet<string>;
  /**
   * The pages `xd prerender` wrote, by URL.
   */
  readonly prerendered: ReadonlyMap<string, PrerenderedPage>;
  readonly render: PageRenderer;
};

/**
 * How the page of a request is answered.
 */
export type PageTarget = {
  /**
   * The template the page is written into.
   */
  readonly template: string;
  /**
   * Whether a page `xd prerender` wrote may answer: not in a language its file, which has no other name, is not written in.
   */
  readonly prerendered: boolean;
  /**
   * The language of the page, in a build holding them all.
   */
  readonly locale?: RenderLocale;
  /**
   * The headers of the request the page depends on, when its URL does not tell its language: a cache keeps one page for each. Added
   * to the `Vary` of the page.
   */
  readonly vary?: string;
};

/**
 * Where the path of a request leads: an answer without a body (a redirect, a 404), or a build, whose files alone answer
 * without `page`.
 */
export type Destination = {
  readonly status: number;
  readonly headers?: Readonly<Record<string, string>>;
} | {
  readonly status?: undefined;
  readonly site: Site;
  readonly page?: PageTarget;
};
