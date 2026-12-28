import type { ExtensionAttributeCompletion } from './extension-attribute-completion.type';
import type { ExtensionAttributeContext } from './extension-attribute-context.type';

/**
 * What an extension proposes where an attribute is being written (`ExtensionEditor.attributes`): the names of the
 * attributes it reserves (see `ExtensionElement.names`) while the name is written, the values it knows while the value
 * of one of them is. Asked of every extension of the registry, on every element, the ones of the components and
 * directives included, after the compiler's own proposals.
 *
 * @param context - Where the attribute is being written.
 * @returns The proposals, none when it has nothing to propose.
 */
export type ExtensionAttributesFunction = (context: ExtensionAttributeContext) => readonly ExtensionAttributeCompletion[] | undefined;
