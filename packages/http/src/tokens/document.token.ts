import { DIToken } from '@xaendar/di';

/**
 * The document of the root creating a value: the `HttpClient` reads its page on the server, its base in the browser.
 */
export const DOCUMENT = /* @__PURE__ */ new DIToken<Node>('Document', { factory: document => document });
