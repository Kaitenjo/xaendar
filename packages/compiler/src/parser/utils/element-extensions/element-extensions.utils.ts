import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model';
import type { Span } from '../../../types/span.type';
import type { ASTNode } from '../../types/ast.type';
import type { AttributeNode } from '../../types/nodes/attribute-node.type';
import type { ConditionalBindingNode } from '../../types/nodes/conditional-binding-node.type';

/**
 * What an extension took from an element: the name of the extension, and the data it kept.
 */
export type TakenElementData = {
  /**
   * The name of the extension.
   */
  readonly extension: string;
  /**
   * What its `attributes` function returned.
   */
  readonly data: unknown;
};

/**
 * Lets the extensions take their attributes out of the attributes of an element, in the order they are given (see
 * `ExtensionElement.attributes`): what an extension removes is not seen by the next one, nor by any later stage.
 *
 * @param registry - The extensions.
 * @param tagName - The tag name of the element.
 * @param attributes - The attributes of the element, which the extensions remove theirs from.
 * @param conditionalBindings - The conditional bindings of the element.
 * @returns What each extension kept, the ones that kept nothing left out.
 * @throws What an extension throws for an attribute that is not valid: an `Error`, its `cause` the span.
 */
export function takeElementData(registry: ExtensionRegistry, tagName: string, attributes: AttributeNode[], conditionalBindings: readonly ConditionalBindingNode[]): TakenElementData[] {
  const taken = new Array<TakenElementData>();
  const entries = registry.elementExtensions;
  for (let i = 0; i < entries.length; i++) {
    const { extension, attributes: take } = entries[i];
    const data = take?.({ tagName, attributes, conditionalBindings });
    if (data !== undefined) {
      taken.push({ extension, data });
    }
  }

  return taken;
}

/**
 * Lets the extensions check the content of an element they took data from, once its children are parsed (see
 * `ExtensionElement.content`).
 *
 * @param registry - The extensions.
 * @param taken - What they took from the element (see {@link takeElementData}).
 * @param tagName - The tag name of the element.
 * @param nameSpan - The span of its tag name.
 * @param children - The nodes of its content.
 * @throws What an extension throws for a content that is not valid: an `Error`, its `cause` the span.
 */
export function checkElementContent(registry: ExtensionRegistry, taken: readonly TakenElementData[], tagName: string, nameSpan: Span, children: readonly ASTNode[]): void {
  for (let i = 0; i < taken.length; i++) {
    const { extension, data } = taken[i];
    registry.elementExtensions.find(entry => entry.extension === extension)?.content?.({ tagName, nameSpan, children, data });
  }
}

/**
 * Gathers what the extensions took from an element, to keep it on the node (see `ElementNode.extensions`).
 *
 * @param taken - What they took from the element.
 * @returns The data by the name of the extension, `undefined` when they took none.
 */
export function toElementExtensions(taken: readonly TakenElementData[]): Record<string, unknown> | undefined {
  return taken.length ? Object.fromEntries(taken.map(({ extension, data }) => [extension, data])) : undefined;
}
