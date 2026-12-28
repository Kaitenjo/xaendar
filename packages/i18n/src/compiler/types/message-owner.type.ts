/**
 * What holds the content of a message the extension checks: an element marked with `i18n`, or a branch of a `@plural` or
 * a `@select`. It words the errors of the content that is not a message (see `assertMessageNodes`).
 */
export type MessageOwner = {
  /**
   * How the errors name the message: `<h1>` for the content of an element, `a @plural` for a branch.
   */
  readonly name: string;
  /**
   * Where the errors say a node cannot be written: `<h1>, marked with i18n`, `a branch of a @plural`.
   */
  readonly place: string;
  /**
   * What the error of a block, a `@let`, a `@render` or a `<template>` advises, after the colon.
   */
  readonly advice: string;
};
