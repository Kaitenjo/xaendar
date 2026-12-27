import type { Route } from './route.type';
import type { TitleContext } from './title-context.type';

/**
 * A `<link>` of the head of a page: it takes the place of the link with the same `rel` and `hreflang`, and the same
 * `href` too for the relations a head holds several of (`preload`, `modulepreload`, `prefetch`, `preconnect`,
 * `dns-prefetch`, `stylesheet`). The element holds the attributes given and no other.
 *
 * @example
 * ```ts
 * { rel: 'preload', href: '/fonts/inter.woff2', as: 'font', type: 'font/woff2', crossorigin: 'anonymous' }
 * ```
 */
export type HeadLink = {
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
 * A `<meta>` of the head of a page, named by `name` (`description`) or by `property` (`og:title`): it takes the place
 * of the meta with the same name or property.
 */
export type HeadMeta = {
  /**
   * Its name, for a meta such as `description`.
   */
  readonly name?: string;
  /**
   * Its property, for a meta such as `og:title`, used when it has no `name`.
   */
  readonly property?: string;
  /**
   * Its value.
   */
  readonly content: string;
};

/**
 * The head of a page, which the function of `withHead()` gives for each navigation: the language of the document, and the links
 * and metas of its head. A `null` read from data the types say nothing of is as leaving the attribute out, and the link without
 * `href` or the meta without `content` with it.
 */
export type PageHead = {
  /**
   * The `lang` of the `<html>` of the document.
   */
  readonly lang?: string;
  /**
   * The `dir` of the `<html>` of the document, the direction of its text: `'rtl'` for Arabic or Hebrew.
   */
  readonly dir?: 'ltr' | 'rtl' | 'auto';
  /**
   * The links of the head.
   */
  readonly links?: readonly HeadLink[];
  /**
   * The metas of the head.
   */
  readonly meta?: readonly HeadMeta[];
  /**
   * The structured data of the page (JSON-LD, what the search engines read of a product, an article, a breadcrumb):
   * each value is written as a `<script type="application/ld+json">` of the head, in place of the ones the document
   * holds. The ones written for a page go with it, as its links and its metas. A `Content-Security-Policy` requiring
   * Trusted Types lists the policy `xaendar#json-ld`: without it they are written all the same, and the browser reports
   * a violation.
   *
   * @example
   * ```ts
   * jsonLd: [{ '@context': 'https://schema.org', '@type': 'Article', headline: title, url }]
   * ```
   */
  readonly jsonLd?: readonly unknown[];
};

/**
 * What the function of `withHead()` reads: the parameters, the query and the preloaded values of the page shown, as for its
 * title, with its path, the routes matched and the title of the routes.
 */
export type HeadContext = TitleContext & {
  /**
   * The path shown, from the root of the application.
   */
  readonly path: string;
  /**
   * The routes matched, the outermost first, as `router.matches()` gives them.
   */
  readonly matches: readonly Route[];
  /**
   * The title of the routes, as `router.title()` gives it, before the template of `withTitle()`: `undefined` without one and
   * while an error page is shown.
   */
  readonly title: string | undefined;
  /**
   * The error of the error page shown, as `router.error()` gives it, `undefined` for any other page: to keep an error
   * page out of the search engines (`robots`), or to leave its canonical link out.
   */
  readonly error: unknown;
  /**
   * The origin of the application, for the URLs a head writes whole (`og:image`, an alternate): the `origin` given to
   * `withHead()`, else the one of the document in the browser and of the request on the server (`http://localhost`
   * without a request).
   */
  readonly origin: string;
  /**
   * The URL of the page shown, whole: the origin, the base of the application and the path, without query nor
   * fragment. What a canonical link and `og:url` hold.
   */
  readonly url: string;
};
