/**
 * An initializer (see `provideInitializer`), given among the providers of a class or of the root: it gives no value and
 * has no token. It is called once, as its injector starts: as the element declaring it is connected, or as the root of
 * a document starts.
 */
export type InitializerProvider = {
  /**
   * The callback. It receives the node providing it: the element declaring it, or the document at the root. A promise
   * it returns is awaited before the next initializer is called; any other value is ignored.
   */
  readonly initializer: (owner: Node) => unknown;
};
