import type { Route } from './route.type';
import type { TitleContext } from './title-context.type';

/**
 * A `<link>` of the head of a page: it takes the place of the link with the same `rel` and `hreflang`.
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
 * and metas of its head.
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
};
