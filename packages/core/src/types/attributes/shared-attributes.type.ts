import type { RenderElementAttribute } from '../render-element-attribute.type';

/**
 * The functions writing and removing the attributes a template binds once some attributes of the application are merged
 * with the other levels writing them (see `writeSharedAttribute` and `removeSharedAttribute` of `utils/attribute-state`),
 * which the runtime installs only then, so that an application sharing none links no merge.
 */
export interface SharedAttributes {
  /**
   * Writes the value a template binds to an attribute, as its opinion when the attribute is merged, else directly.
   */
  readonly write: (element: Element, attribute: RenderElementAttribute, value: unknown) => void;
  /**
   * Removes the value a template bound to an attribute, giving back the value of the sources below when it is merged.
   */
  readonly remove: (element: Element, attribute: RenderElementAttribute) => void;
}
