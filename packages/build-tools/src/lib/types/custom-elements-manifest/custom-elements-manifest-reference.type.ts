/**
 * A reference to a class, in a Custom Elements Manifest.
 */
export type CustomElementsManifestReference = {
  /**
   * The name of the class.
   */
  name: string;
  /**
   * The module of the package declaring it, for a class of the package.
   */
  module?: string;
  /**
   * The package declaring it, for a class of another one.
   */
  package?: string;
};
