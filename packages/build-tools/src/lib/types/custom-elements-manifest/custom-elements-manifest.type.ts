import type { CustomElementsManifestModule } from './custom-elements-manifest-module.type';

/**
 * The Custom Elements Manifest of a library (`custom-elements.json`), as the schema of the community describes it: the
 * file the editors, Storybook and the documentation tools read the elements of a package from.
 */
export type CustomElementsManifest = {
  /**
   * The version of the schema the file follows.
   */
  schemaVersion: '2.1.0';
  /**
   * The modules of the package declaring or exporting an element.
   */
  modules: CustomElementsManifestModule[];
};
