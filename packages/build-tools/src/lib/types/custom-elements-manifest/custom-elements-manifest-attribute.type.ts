import type { CustomElementsManifestTyped } from './custom-elements-manifest-typed.type';

/**
 * An attribute of an element, in a Custom Elements Manifest: the one of an input declaring `@Attribute`.
 */
export type CustomElementsManifestAttribute = Omit<CustomElementsManifestTyped, 'optional'> & {
  /**
   * The value of the input when the element has no such attribute.
   */
  default?: string;
  /**
   * The property it writes.
   */
  fieldName: string;
};
