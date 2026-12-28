import type { ElementNode } from '../../parser/types/nodes/element-node.type';
import type { ExtensionDefinition } from './extension-definition.type';
import type { ExtensionElementContext } from './extension-element-context.type';

/**
 * What an extension leads to where the cursor rests on an element holding data of the extension (`ElementNode.extensions`,
 * `ExtensionEditorElement.definition`), asked after the compiler found nothing to lead to there.
 *
 * @param element - The innermost element of the extension holding the offset.
 * @param context - Where the cursor is.
 * @returns The definitions, none when it leads nowhere.
 */
export type ExtensionElementDefinitionFunction = (element: ElementNode, context: ExtensionElementContext) => readonly ExtensionDefinition[] | undefined;
