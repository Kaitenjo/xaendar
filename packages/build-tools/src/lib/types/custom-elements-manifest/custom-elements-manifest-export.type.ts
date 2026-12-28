import type { CustomElementsManifestReference } from './custom-elements-manifest-reference.type';

/**
 * What a module of the package exports, in a Custom Elements Manifest: the class of an element (`js`), or its tag
 * (`custom-element-definition`), which importing the module defines.
 */
export type CustomElementsManifestExport = {
  /**
   * The kind of export.
   */
  kind: 'js' | 'custom-element-definition';
  /**
   * The name the class is exported as, or the tag.
   */
  name: string;
  /**
   * The class.
   */
  declaration: CustomElementsManifestReference;
};
