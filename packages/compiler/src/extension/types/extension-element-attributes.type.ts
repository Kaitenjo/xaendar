import type { AttributeNode } from '../../parser/types/nodes/attribute-node.type';
import type { ConditionalBindingNode } from '../../parser/types/nodes/conditional-binding-node.type';

/**
 * What the compiler gives an extension to take its attributes from an element (see `ExtensionElement.attributes`): the
 * start tag of the element once all its attributes are read, before any stage sees them.
 */
export type ExtensionElementAttributes = {
  /**
   * The tag name of the element.
   */
  readonly tagName: string;
  /**
   * The attributes of the element, in the order they are written. The extension removes the ones it takes (`splice`),
   * so that no later stage, nor the generated code, sees them: what it leaves stays an ordinary attribute.
   */
  readonly attributes: AttributeNode[];
  /**
   * The conditional bindings of the element, whose branches write attributes of their own: an attribute an extension
   * cannot take from a branch is an error it reports, as the ones of the element.
   */
  readonly conditionalBindings: readonly ConditionalBindingNode[];
};
