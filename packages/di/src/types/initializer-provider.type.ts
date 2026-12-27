/**
 * The brand telling what an {@link InitializerProvider} can be given to: it exists in the types only.
 */
declare const PLACE: unique symbol;

/**
 * An initializer, given among the providers of a class or of the root: it gives no value and has no token. It is called
 * once, as its injector starts: as the element declaring it is connected, or as the root of a document starts.
 *
 * `provideInitializer`, `provideRootInitializer` and `waitForInitializers` make one, an object written by hand is
 * refused: calling them is what brings the code starting the injectors into an application, which holds none otherwise.
 *
 * @template Place - What it can be given to: `'class'` for `@Provide`, `'root'` for `provideRoot`; both by default.
 */
export type InitializerProvider<Place extends 'class' | 'root' = 'class' | 'root'> = {
  /**
   * The callback. It receives the node providing it: the element declaring it, or the document at the root. A promise
   * it returns is awaited before the next initializer is called; any other value is ignored.
   */
  readonly initializer: (owner: Node) => unknown;
  /**
   * Never read: it tells the initializers of a class and the ones of the root from each other and from any other object.
   */
  readonly [PLACE]: { readonly [Name in Place]: true };
};
