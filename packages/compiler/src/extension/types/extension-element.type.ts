import type { ExtensionElementAttributesFunction } from './extension-element-attributes-function.type';
import type { ExtensionElementContentFunction } from './extension-element-content-function.type';

/**
 * What an extension adds to the elements of a template: attributes it reserves, which it takes out of the attributes of
 * the element, and the check of the content of the elements it took them from. Without an extension the attributes it
 * names are ordinary attributes, and inputs of the components.
 *
 * @example
 * element: { names: ['tip'], attributes: takeTip, content: assertTipContent }
 */
export type ExtensionElement = {
  /**
   * The names of the attributes it reserves, in lower case letters, digits and `-`: an attribute written with the name,
   * or with the name as a prefix (`tip` and `tip.title`, as `class` and `class.active`), is read in lower case by the
   * parser (an error written otherwise: the browser reads the name of an attribute in any case, so every stage compares
   * it in lower case), and belongs to this extension alone (two extensions reserving a name, or one of the names
   * of the compiler, are rejected).
   */
  names?: readonly string[];
  /**
   * Takes its attributes out of the attributes of an element, once all are read.
   */
  attributes?: ExtensionElementAttributesFunction;
  /**
   * Checks the content of an element it took data from, once its children are parsed.
   */
  content?: ExtensionElementContentFunction;
};
