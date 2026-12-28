/**
 * Where the nodes of a function the server generator writes are rendered: `ServerParent` of `@xaendar/ssr-compiler`, which
 * the extension does not depend on, so that it describes the part it reads.
 */
export type ServerParent = {
  /**
   * The identifier the names of the functions written for the nodes start with.
   */
  readonly id: string;
  /**
   * The tag name of the element the nodes are rendered into, `undefined` for the root of the component.
   */
  readonly tag?: string;
  /**
   * Whether the nodes end where the node they are rendered into does.
   */
  readonly end?: boolean;
};
