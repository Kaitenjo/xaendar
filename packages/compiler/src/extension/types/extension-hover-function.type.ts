import type { ExtensionNode } from '../../parser/types/nodes/extension-node.type';
import type { ExtensionHover } from './extension-hover.type';
import type { ExtensionNodeContext } from './extension-node-context.type';

/**
 * What an extension shows where the cursor rests on one of its nodes (`ExtensionEditor.hover`), asked after the compiler
 * found nothing to show there.
 *
 * @param node - The innermost node of the extension holding the offset.
 * @param context - Where the cursor is.
 * @returns The hover, `undefined` when it has nothing to show.
 */
export type ExtensionHoverFunction = (node: ExtensionNode, context: ExtensionNodeContext) => ExtensionHover | undefined;
