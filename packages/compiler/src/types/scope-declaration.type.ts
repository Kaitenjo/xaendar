import type { ScopeEntry } from './scope-entry.type';

/**
 * What a module exporting a scope declares, `export const legacy = createScope('legacy', { elements, directives })`
 * (see `readScopeExport`): the name of the scope, and where the classes of its components and of its directives come
 * from, resolved by the cache of the compilation like the `@import`s of a template.
 */
export type ScopeDeclaration = {
  /**
   * The name of the scope, which the templates write before the tag or the selector (`<legacy:acme-button>`).
   */
  readonly name: string;
  /**
   * The components of the scope, by the tag name they are created with in it.
   */
  readonly elements: readonly ScopeEntry[];
  /**
   * The directives of the scope, by the selector they are applied with in it.
   */
  readonly directives: readonly ScopeEntry[];
};
