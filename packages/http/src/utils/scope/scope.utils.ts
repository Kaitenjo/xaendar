import type { HttpOptions } from '../../types/http-options.type';
import type { HttpScope } from '../../types/http-scope.type';
import { DEV_MODE } from '../dev-mode/dev-mode.util';

/**
 * The options without `provideHttp`: no interceptor, the origins of `ssr.origin`.
 */
export const DEFAULT_OPTIONS: HttpOptions = { interceptors: [], origin: undefined, cookieOrigins: [] };

/**
 * Reads the options in the root of a document, from it or from a node in development, `undefined` until {@link readRootWith} gives it.
 */
let readRoot: ((node: Node) => HttpScope) | undefined;

/**
 * The key, on `globalThis`, of how many times `resetRoot` of `@xaendar/di` was called, which forgets what the root was
 * asked: read there, since a module importing `di` for it would bring the injector into every bundle.
 */
const ROOT_RESETS = /* @__PURE__ */ Symbol.for('xaendar.rootResets');

/**
 * The resets of the root (see {@link ROOT_RESETS}) when the last request of the document of the page was sent with the
 * default options, no root being read; `undefined` without any.
 */
let sentWithoutRoot: number | undefined;

/**
 * Gives what `httpRequest()` sends the requests of a node with in the browser.
 *
 * N.B. Deliberate: the root is read only once `provideHttp` was called, which gives the function reading it. Without it
 * no root gives options, and an application using `httpRequest()` alone leaves the injector of `@xaendar/di` out of its
 * bundle. On the server the root is always read: it aborts the requests with the page.
 *
 * @param node - A node of the document, or the document.
 * @returns What its requests are sent with.
 */
export function scopeOf(node: Node): HttpScope {
  const owner = (node.ownerDocument ?? node) as Document;
  if (readRoot) {
    // From the node, a test finds the options given to its fixture
    return readRoot(DEV_MODE && node.isConnected ? node : owner);
  }

  if (owner === document) {
    sentWithoutRoot = countResets();
  }

  return { document: owner, options: DEFAULT_OPTIONS };
}

/**
 * Has {@link scopeOf} read the options in the root of the documents. After a request of the document of the page, its
 * root is read at once, as that request would have: `provideRoot` then refuses the options, which came too late for it.
 *
 * @param reader - Reads the root of a document, from it or from a node in development.
 */
export function readRootWith(reader: (node: Node) => HttpScope): void {
  readRoot = reader;
  const sent = sentWithoutRoot;
  sentWithoutRoot = undefined;
  if (sent === countResets()) {
    reader(document);
  }
}

/**
 * Counts how many times the root was reset (see {@link ROOT_RESETS}).
 *
 * @returns The count.
 */
function countResets(): number {
  return (globalThis as { [ROOT_RESETS]?: number })[ROOT_RESETS] ?? 0;
}
