import type { CustomElementsManifestDocumented } from './custom-elements-manifest-documented.type';

/**
 * A custom property of CSS an element reads, in a Custom Elements Manifest: the ones its JSDoc declares with `@cssprop`.
 */
export type CustomElementsManifestCssProperty = CustomElementsManifestDocumented & {
  /**
   * Its value when the page sets none.
   */
  default?: string;
  /**
   * Its syntax, as `@property` writes it (`<color>`).
   */
  syntax?: string;
};
