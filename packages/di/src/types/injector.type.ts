/**
 * The brand telling an {@link Injector} from any other object: it exists in the types only.
 */
declare const INJECTOR: unique symbol;

/**
 * An injector out of the DOM (see `createInjector`): it holds the values of its providers, created the first time they
 * are injected, and is given to a node with `provideOn`. Opaque: it is used only through the functions of the package,
 * `inject(injector, token)`, `provideOn`, `createInjector` as a parent, and `[Symbol.dispose]()`, which disposes of its
 * values and unlinks it from the nodes it is given to. `using` works where `Symbol.dispose` exists: Firefox from 141,
 * Safari from 27.3.
 */
export type Injector = Disposable & {
  /**
   * Never read: it tells an injector from any other disposable object.
   */
  readonly [INJECTOR]: true;
};
