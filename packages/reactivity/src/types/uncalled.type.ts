/**
 * What `length` and `name` of a signal are in the types. They are the ones of the function a signal is, so reading them
 * is a call forgotten: as functions they fit neither a comparison nor a value of the type expected, and the error holds the
 * sentence they return. Their `this` is `never`, so that calling them, `items.length()`, is an error too.
 *
 * N.B. The type returned is written in each member on purpose: a name given to it would take its place in the errors.
 * The compiler tells these members by the sentence (`UNCALLED_PROPERTY` in its `uncalled-values.utils.ts`).
 */
export type Uncalled = {
  /**
   * The parameters of the function, never the length of the value: `items().length`.
   */
  readonly length: (this: never) => 'call the signal to read its value';
  /**
   * The name of the function, never the one of the value: `user().name`.
   */
  readonly name: (this: never) => 'call the signal to read its value';
};
