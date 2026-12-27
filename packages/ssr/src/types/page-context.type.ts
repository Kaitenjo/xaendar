import type { WaitingPage } from '../dom/types/waiting-page.type';

/**
 * What the code of a page knows of its page, also after an `await` (see `runInPage`).
 *
 * N.B. Deliberate: it holds nothing else of the page. A timer, a socket or a cache the code of a page starts keeps, as
 * long as it lives, the context it was started in: holding the runtime, it would keep the page and the request of its
 * visitor.
 */
export type PageContext = WaitingPage & {
  /**
   * The locale of the page (`RenderOptions.locale`), which `locale` of `@xaendar/i18n` reads: `undefined` for a page given
   * none.
   */
  locale?: string;
};
