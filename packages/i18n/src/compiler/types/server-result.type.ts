import type { ServerFunction } from './server-function.type';

/**
 * The code the server generator writes for a node: `ServerTransitionResult` of `@xaendar/ssr-compiler`, which the
 * extension does not depend on, so that it describes the part it returns.
 */
export type ServerResult = {
  /**
   * The pieces of the code rendering the node, in order: a statement, or the HTML known when the template is compiled.
   */
  readonly pieces: Array<{ readonly statement: string } | { readonly html: string }>;
  /**
   * The functions the code calls, by name.
   */
  readonly functionsToProcess: ReadonlyMap<string, ServerFunction>;
};
