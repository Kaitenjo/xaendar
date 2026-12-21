import type { CompilerExtension } from '../../types/compiler-extension.type';
import { ExtensionRegistry } from '../../registry/extension-registry.model';

/**
 * Builds the registry of the extensions of a compilation, checking them: every extension is written for the API the
 * compiler provides, names and keywords are unique, every lexer state a block names is declared, and every node an
 * extension registers (a block it declares, or a function of a stage it gives) can be parsed, type-checked and generated for
 * the browser. A node lacking a stage is an error naming the extension and the node, rather than a template failing where
 * it is used. The generators for the server are checked where the registry is used for one (see
 * `ExtensionRegistry.assertServerStages`).
 *
 * @example
 * createRegistry([defineExtension({ name: '@acme/fake', apiVersion: EXTENSION_API_VERSION, lexer: { blocks: [{ keyword: 'shout' }] } })]); // Error: Extension "@acme/fake" registers the node "shout" without a type-check …
 *
 * @param extensions - The extensions, in the order they are applied.
 * @returns The registry.
 * @throws When an extension is not valid.
 */
export function createRegistry(extensions: readonly CompilerExtension[] = []): ExtensionRegistry {
  return new ExtensionRegistry(extensions);
}
