import type { ElementNode } from '../../parser/types/nodes/element-node.type';
import type { ExtensionSemanticToken } from './extension-semantic-token.type';

/**
 * What an extension colors in each element holding data of the extension (`ElementNode.extensions`,
 * `ExtensionEditorElement.semanticTokens`): the parts the extension took from the element, such as the attributes it
 * reserves, not the ones of its content, which the editor reads on its own.
 *
 * @param element - An element holding data of the extension.
 * @returns The tokens, none when it colors nothing.
 */
export type ExtensionElementSemanticTokensFunction = (element: ElementNode) => readonly ExtensionSemanticToken[] | undefined;
