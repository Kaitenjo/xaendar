import type { ExtensionElementContent } from './extension-element-content.type';

/**
 * Checks the content of an element the extension took data from, once its children are parsed (also for a self-closing
 * tag, whose content is empty).
 *
 * @param element - The element, its content and the data the extension took from it.
 * @throws An `Error`, whose `cause` is the span it is about, when the content is not valid for what the element says.
 */
export type ExtensionElementContentFunction = (element: ExtensionElementContent) => void;
