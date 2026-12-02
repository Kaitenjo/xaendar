/**
 * An initializer (see `provideInitializer`), given among the providers of a class, of a node or of the root: it gives
 * no value and has no token. It runs once, the first time a lookup looks at those providers.
 */
export type InitializerProvider = {
  /**
   * The callback. It receives the node providing it: the element declaring it, or the document at the root.
   */
  readonly initializer: (owner: Node) => void;
};
