import type { HeadContext, PageHead } from './page-head.type';

/**
 * The options of the router, given to `provideRouter` after the routes.
 */
export type RouterOptions = {
  /**
   * The element shown when a guard, a preload or a loading throws for a route declaring no `errorComponent`, nor any
   * of its parents: without it, the navigation fails (`navigate` rejects, a link reports the error).
   */
  readonly errorComponent?: CustomElementConstructor;
  /**
   * Whether a screen reader is told the page shown after each navigation changing the path (`true` by default): a
   * polite live region, visually hidden, receives the `document.title`, else the path.
   */
  readonly announce?: boolean;
  /**
   * Makes the `document.title` of the title of the routes (`title => \`${title} · Shop\``), the title itself without.
   */
  readonly title?: (title: string) => string;
  /**
   * Gives the head of the page after each navigation, once its title is written: the `lang` of the `<html>`, and the
   * links and metas of the head (a canonical URL, the alternates in other languages, a description, the metas of Open
   * Graph). In the browser each link or meta takes the place of the element of `document.head` with the same `rel` and
   * `hreflang`, or the same `name` or `property`, else is appended to it, and the ones written for the page left and not
   * given again are removed; on the server they go into the page, which `fillPageTemplate` writes into the template.
   * `undefined` changes nothing.
   */
  readonly head?: (context: HeadContext) => PageHead | undefined;
  /**
   * Whether the navigations are animated with `document.startViewTransition` where the browser has it (`false` by
   * default; `navigate` decides per call with `viewTransition`), the first URL excepted. Its types are
   * `xd-<navigationType>` (`xd-push`, `xd-replace`, `xd-reload`, `xd-traverse`), plus `xd-back` or `xd-forward` for a
   * move in the history, for `:active-view-transition-type()` in the CSS.
   */
  readonly viewTransitions?: boolean;
};
