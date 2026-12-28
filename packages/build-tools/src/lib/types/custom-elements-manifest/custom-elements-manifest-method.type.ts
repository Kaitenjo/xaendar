import type { CustomElementsManifestDocumented } from './custom-elements-manifest-documented.type';
import type { CustomElementsManifestType } from './custom-elements-manifest-type.type';
import type { CustomElementsManifestTyped } from './custom-elements-manifest-typed.type';

/**
 * A public method of an element, in a Custom Elements Manifest.
 */
export type CustomElementsManifestMethod = CustomElementsManifestDocumented & {
  /**
   * The kind of member.
   */
  kind: 'method';
  /**
   * Its parameters, absent when it takes none.
   */
  parameters?: CustomElementsManifestTyped[];
  /**
   * What it returns.
   */
  return: {
    /**
     * The type it returns.
     */
    type: CustomElementsManifestType;
  };
};
