import type { ExtensionElementAttributes } from './extension-element-attributes.type';

/**
 * Takes the attributes an extension reserves out of the attributes of an element, once all are read (see
 * `ExtensionElement.attributes`).
 *
 * @param element - The start tag of the element.
 * @returns What the extension keeps of the element, stored in `ElementNode.extensions` under its name for the later
 *   stages and for `ExtensionElementContentFunction`, `undefined` when the element has nothing of it: the element then
 *   carries no data of the extension, and its content hook is not called.
 * @throws An `Error`, whose `cause` is the span it is about, when what the element writes is not valid.
 */
export type ExtensionElementAttributesFunction = (element: ExtensionElementAttributes) => unknown;
