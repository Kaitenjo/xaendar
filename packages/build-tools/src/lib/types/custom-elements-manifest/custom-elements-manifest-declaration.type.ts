import type { CustomElementsManifestAttribute } from './custom-elements-manifest-attribute.type';
import type { CustomElementsManifestCssProperty } from './custom-elements-manifest-css-property.type';
import type { CustomElementsManifestDocumented } from './custom-elements-manifest-documented.type';
import type { CustomElementsManifestField } from './custom-elements-manifest-field.type';
import type { CustomElementsManifestMethod } from './custom-elements-manifest-method.type';
import type { CustomElementsManifestReference } from './custom-elements-manifest-reference.type';
import type { CustomElementsManifestTyped } from './custom-elements-manifest-typed.type';

/**
 * An element of the package, in a Custom Elements Manifest. A list is absent when it holds nothing.
 */
export type CustomElementsManifestDeclaration = CustomElementsManifestDocumented & {
  /**
   * The kind of declaration: an element is a class.
   */
  kind: 'class';
  /**
   * Tells an element from any other class.
   */
  customElement: true;
  /**
   * The tag of the element.
   */
  tagName: string;
  /**
   * The class it extends.
   */
  superclass?: CustomElementsManifestReference;
  /**
   * Its inputs and its public methods.
   */
  members?: Array<CustomElementsManifestField | CustomElementsManifestMethod>;
  /**
   * The attributes writing its inputs.
   */
  attributes?: CustomElementsManifestAttribute[];
  /**
   * The events it dispatches, the ones of its models included.
   */
  events?: CustomElementsManifestTyped[];
  /**
   * The slots of its template.
   */
  slots?: CustomElementsManifestDocumented[];
  /**
   * The parts its template exposes to `::part()`.
   */
  cssParts?: CustomElementsManifestDocumented[];
  /**
   * The custom properties of CSS its JSDoc declares.
   */
  cssProperties?: CustomElementsManifestCssProperty[];
};
