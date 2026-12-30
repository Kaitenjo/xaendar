import type { HttpOptions } from '../../types/http-options.type';
import type { HttpScope } from '../../types/http-scope.type';

/**
 * The options without `provideHttp`: no interceptor, the origins of `ssr.origin`.
 */
export const DEFAULT_OPTIONS: HttpOptions = { interceptors: [], origin: undefined, cookieOrigins: [] };

/**
 * Reads the options in the root of a document, `undefined` until {@link readRootWith} gives it.
 */
let readRoot: ((document: Document) => HttpScope) | undefined;

/**
 * Whether a request of the document of the page was sent with the default options, no root being read.
 */
let sentWithoutRoot = false;

/**
 * Gives what `httpResource` sends the requests of a node with in the browser.
 *
 * N.B. Deliberate: the root is read only once `provideHttp` was called, which gives the function reading it. Without it
 * no root gives options, and an application using `httpResource` alone leaves the injector of `@xaendar/di` out of its
 * bundle. On the server the root is always read: it aborts the requests with the page.
 *
 * @param node - A node of the document, or the document.
 * @returns What its requests are sent with.
 */
export function scopeOf(node: Node): HttpScope {
  const owner = (node.ownerDocument ?? node) as Document;
  if (readRoot) {
    return readRoot(owner);
  }

  sentWithoutRoot ||= owner === document;
  return { document: owner, options: DEFAULT_OPTIONS };
}

/**
 * Has {@link scopeOf} read the options in the root of the documents. After a request of the document of the page, its
 * root is read at once, as that request would have: `provideRoot` then refuses the options, which came too late for it.
 *
 * @param reader - Reads the root of a document.
 */
export function readRootWith(reader: (document: Document) => HttpScope): void {
  readRoot = reader;
  if (sentWithoutRoot) {
    sentWithoutRoot = false;
    reader(document);
  }
}
