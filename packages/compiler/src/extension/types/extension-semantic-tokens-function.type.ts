import type { ExtensionNode } from '../../parser/types/nodes/extension-node.type';
import type { ExtensionSemanticToken } from './extension-semantic-token.type';

/**
 * What an extension colors in each of its nodes (`ExtensionEditor.semanticTokens`): the parts of the node itself, not the
 * ones of its content, which the editor reads on its own.
 *
 * @param node - A node of the extension.
 * @returns The tokens, none when it colors nothing.
 */
export type ExtensionSemanticTokensFunction = (node: ExtensionNode) => readonly ExtensionSemanticToken[] | undefined;
