import type { ExtensionNode } from '../../parser/types/nodes/extension-node.type';
import type { ExtensionDefinition } from './extension-definition.type';
import type { ExtensionNodeContext } from './extension-node-context.type';

/**
 * What an extension leads to where the cursor rests on one of its nodes (`ExtensionEditor.definition`), asked after the
 * compiler found nothing to lead to there.
 *
 * @param node - The innermost node of the extension holding the offset.
 * @param context - Where the cursor is.
 * @returns The definitions, none when it leads nowhere.
 */
export type ExtensionDefinitionFunction = (node: ExtensionNode, context: ExtensionNodeContext) => readonly ExtensionDefinition[] | undefined;
