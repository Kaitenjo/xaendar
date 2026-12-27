import { type DefinitionInfo, InternalSymbolName } from 'typescript';

/**
 * Leaves out of the definitions of a name the call signature of the type of its value.
 *
 * TypeScript answers two definitions for the name of a value called through its type, as every signal is read
 * (`items()`): the member, and the signature written in the type of the signals, the same for each of them.
 *
 * @param definitions - The definitions TypeScript answers.
 * @returns The definitions without the call signature, all of them when the signature is the only one.
 */
export function withoutCallSignature(definitions: readonly DefinitionInfo[]): readonly DefinitionInfo[] {
  const declarations = definitions.filter(({ name }) => name !== InternalSymbolName.Call);
  return declarations.length ? declarations : definitions;
}
