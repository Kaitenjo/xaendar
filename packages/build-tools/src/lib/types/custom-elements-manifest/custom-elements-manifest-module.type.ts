import type { CustomElementsManifestDeclaration } from './custom-elements-manifest-declaration.type';
import type { CustomElementsManifestExport } from './custom-elements-manifest-export.type';

/**
 * A module of the package, in a Custom Elements Manifest.
 */
export type CustomElementsManifestModule = {
  /**
   * The kind of module, the only one the schema has.
   */
  kind: 'javascript-module';
  /**
   * The path of the JavaScript of the module, relative to the root of the package.
   */
  path: string;
  /**
   * The elements it declares.
   */
  declarations: CustomElementsManifestDeclaration[];
  /**
   * The elements it exports and defines.
   */
  exports: CustomElementsManifestExport[];
};
