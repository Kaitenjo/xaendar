import type { RenderedPage } from '@xaendar/common';

/**
 * A component rendered on the server for a test by `renderFixture` of `@xaendar/ssr/testing`: its HTML, the page
 * `renderPage` gave and the warnings written while it rendered.
 */
export type ServerFixture = {
  /**
   * The HTML of the page, without the script of the event contract unless the options of `renderFixture` keep it
   * (`contract: true`): the element of the component and its declarative shadow root, the comments marking the dynamic
   * parts for the browser, then the transfer state. The marks of the inline styles are hashes of their rules, the same at
   * each render: the HTML is fit for a snapshot as it is.
   */
  readonly html: string;
  /**
   * The page `renderPage` gave: its status, its redirection, its title, its language, the links and metas of its head,
   * and its HTML as written, the event contract included.
   */
  readonly page: RenderedPage;
  /**
   * What was written with `console.warn` while the page rendered, each warning its arguments joined by a space: a
   * resource left out of the transfer state, for instance.
   */
  readonly warnings: readonly string[];
  /**
   * Gives the HTML without the comments marking its dynamic parts (`<!---->`, `<!--xd-if:0-->`, `<!--/xd-for-->`, see
   * `stripMarkers`), the `data-xd-*` attributes kept: what an assertion on the content reads.
   *
   * @returns The HTML without its markers.
   */
  markup(): string;
};
