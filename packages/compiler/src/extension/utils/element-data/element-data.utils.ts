import type { ElementNode } from '../../../parser/types/nodes/element-node.type';

/**
 * Reads what an extension took from an element (see `ExtensionElementAttributesFunction`).
 *
 * @example
 * const marker = getElementData<TipData>(element, '@acme/tip')?.tip;
 *
 * @param element - The element.
 * @param extension - The name of the extension.
 * @returns The data the extension kept, typed as the caller says, `undefined` when it took nothing from the element.
 */
export function getElementData<T>(element: Pick<ElementNode, 'extensions'>, extension: string): T | undefined {
  const { extensions } = element;
  return extensions && Object.hasOwn(extensions, extension) ? extensions[extension] as T : undefined;
}
