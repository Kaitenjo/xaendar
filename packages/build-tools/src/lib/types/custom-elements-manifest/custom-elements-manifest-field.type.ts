import type { CustomElementsManifestTyped } from './custom-elements-manifest-typed.type';

/**
 * A property of an element, in a Custom Elements Manifest: one of its inputs.
 */
export type CustomElementsManifestField = Omit<CustomElementsManifestTyped, 'optional'> & {
  /**
   * The kind of member.
   */
  kind: 'field';
  /**
   * Its value until it is assigned, as the source writes it.
   */
  default?: string;
  /**
   * The attribute writing it, for an input declaring `@Attribute`.
   */
  attribute?: string;
};
