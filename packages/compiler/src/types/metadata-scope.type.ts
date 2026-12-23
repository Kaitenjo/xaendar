/**
 * The scope of a template a component or a directive is used through (`<legacy:acme-button>`, `@@legacy:tooltip`):
 * its metadata, copied for the template, is found by the qualified selector, and the generated code reads the scope by
 * the name the template imports it with.
 */
export type MetadataScope = {
  /**
   * The name of the scope, as `createScope` declares it.
   */
  readonly name: string;
  /**
   * The name the template imports the scope with (`@import { legacy } from './scopes'`).
   */
  readonly local: string;
  /**
   * The tag name of the component, or the selector of the directive, in the scope, which may differ from the selector
   * its class declares.
   */
  readonly key: string;
  /**
   * The module the one of the scope imports the class from, as it writes it.
   */
  readonly path: string;
};
