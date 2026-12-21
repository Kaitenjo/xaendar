import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model';
import type { ElementNamespace } from '../../../types/element-namespace.type';

/**
 * What the layout of a template is read from, and where it is read at.
 */
export type Reader = {
  /**
   * The text of the template.
   */
  readonly source: string;
  /**
   * The index of the next character to read.
   */
  position: number;
  /**
   * How many groups enclose what is being read: the content of the template, of an element or of a block, the items
   * of a tag, of the parentheses of a directive or of the braces of a conditional binding.
   */
  depth: number;
  /**
   * The namespace the elements being read are created in, as the parser tells it (`getChildrenNamespace`): only an
   * element of HTML is void.
   */
  namespace: ElementNamespace;
  /**
   * The extensions, whose blocks are read as the ones of the compiler when they give the layout of their blocks.
   */
  readonly registry?: ExtensionRegistry;
};
