import type { ComponentInputDescription } from './component-input-description.type';
import type { CustomElementsManifestDeclaration } from './custom-elements-manifest/custom-elements-manifest-declaration.type';
import type { CustomElementsManifestMethod } from './custom-elements-manifest/custom-elements-manifest-method.type';

/**
 * A component, as a tool showing it reads it (see `createComponentDescriber`): what the Custom Elements Manifest tells of an element, its inputs
 * by the names the templates bind them with.
 */
export type ComponentDescription = Pick<CustomElementsManifestDeclaration, 'name' | 'description' | 'deprecated' | 'events' | 'slots' | 'cssParts' | 'cssProperties'> & {
  /**
   * Its inputs.
   */
  inputs: ComponentInputDescription[];
  /**
   * Its public methods.
   */
  methods: CustomElementsManifestMethod[];
};
