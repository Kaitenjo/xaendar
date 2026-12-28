import type { ElementNode } from '../../parser/types/nodes/element-node.type';
import type { ExtensionElementContext } from './extension-element-context.type';
import type { ExtensionHover } from './extension-hover.type';

/**
 * What an extension shows where the cursor rests on an element holding data of the extension (`ElementNode.extensions`,
 * `ExtensionEditorElement.hover`), asked after the compiler found nothing to show there. The element holds the offset
 * anywhere: its attributes, its tag, its content.
 *
 * @param element - The innermost element of the extension holding the offset.
 * @param context - Where the cursor is.
 * @returns The hover, `undefined` when it has nothing to show.
 */
export type ExtensionElementHoverFunction = (element: ElementNode, context: ExtensionElementContext) => ExtensionHover | undefined;
