import type { ServerPage } from '../../types/server-page.type';

/**
 * The key under which `@xaendar/ssr` gives the document of a page its {@link ServerPage}.
 */
const PAGE = /* @__PURE__ */ Symbol.for('xaendar.page');

/**
 * Gives the page a document is rendered for.
 *
 * @param document - The document.
 * @returns The page, `undefined` for a document `@xaendar/ssr` does not render: the one of the browser.
 */
export function pageOf(document: Node): ServerPage | undefined {
  return (document as unknown as { readonly [PAGE]?: ServerPage })[PAGE];
}
