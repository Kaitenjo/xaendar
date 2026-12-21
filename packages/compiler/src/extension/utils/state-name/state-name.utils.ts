import type { ExtensionStateName } from '../../types/extension-state-name.type';

/**
 * Qualifies the name of a lexer state of an extension, as the lexer finds it in its table.
 *
 * @example
 * getExtensionStateName('@acme/fake', 'count'); // '@acme/fake:count'
 *
 * @param extension - The name of the extension.
 * @param state - The name of the state, as the extension declares it.
 * @returns The qualified name, which a transition function returns to move to the state.
 */
export function getExtensionStateName(extension: string, state: string): ExtensionStateName {
  return `${extension}:${state}`;
}
