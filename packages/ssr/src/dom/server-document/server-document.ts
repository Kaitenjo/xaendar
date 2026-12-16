import type { ServerPage } from '../../types/server-page.type';

/**
 * The key of the page (see `ServerPage`) on the document of a page rendered on the server.
 *
 * N.B. A key of the global symbol registry, so that the code of a page (`@xaendar/router`) reads it without depending on
 * `@xaendar/ssr`: never change it.
 */
export const PAGE = Symbol.for('xaendar.page');

/**
 * The document of a page rendered on the server: the parent of the element of its root, the last node the code reading
 * the tree of the server DOM reaches, as the document of a browser (see `ServerElement.parentNode`). Each page has its
 * own, so that what such code keeps by document is never shared by the pages rendered at the same time. It holds the
 * request and the response of its page under {@link PAGE}, which the initializers of its root, called with it, read.
 */
export class ServerDocument {
  /**
   * The type of the node, the one of a document.
   */
  public readonly nodeType = 9;
  /**
   * The parent of the node: a document has none.
   */
  public readonly parentNode = null;
  /**
   * The request and the response of the page, `undefined` for a document created outside of a page.
   */
  public readonly [PAGE]: ServerPage | undefined;

  /**
   * Creates the document of a page.
   *
   * @param page - The request and the response of the page.
   */
  public constructor(page?: ServerPage) {
    this[PAGE] = page;
  }
}
