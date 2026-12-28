import type { CustomElementsManifestDocumented } from './custom-elements-manifest-documented.type';
import type { CustomElementsManifestType } from './custom-elements-manifest-type.type';

/**
 * Something with a type, in a Custom Elements Manifest: an event (the type of its object) or a parameter of a method.
 */
export type CustomElementsManifestTyped = CustomElementsManifestDocumented & {
  /**
   * The type.
   */
  type?: CustomElementsManifestType;
  /**
   * Whether a parameter can be left out.
   */
  optional?: true;
};
