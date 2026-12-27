import type { AttributeOwner } from './attribute-owner.type';

/**
 * What the `dataset` and the reflected properties of an element read, write, list and remove its attributes through.
 */
export type ElementAttributes = AttributeOwner & {
  /**
   * Lists the names of the attributes.
   */
  getAttributeNames(): string[];
  /**
   * Removes an attribute.
   */
  removeAttribute(name: string): void;
};
