import { EXTENSION_API_VERSION } from '../../../costants/extension-api-version.constant';
import type { CompilerExtension } from '../../types/compiler-extension.type';

/**
 * Declares a compiler extension: checks the version of the API it is written against, and returns it frozen, so that
 * nothing changes what a compilation reads once it is built.
 *
 * @example
 * export default defineExtension({ name: '@acme/fake', apiVersion: EXTENSION_API_VERSION, lexer: { blocks: [{ keyword: 'shout' }] }, … });
 *
 * @param extension - The extension.
 * @returns The extension, frozen.
 * @throws When it is written for another version of the API.
 */
export function defineExtension(extension: CompilerExtension): Readonly<CompilerExtension> {
  if (extension.apiVersion !== EXTENSION_API_VERSION) {
    throw new Error(`Extension "${extension.name}" is written for the API ${extension.apiVersion} of the compiler, which provides the API ${EXTENSION_API_VERSION}: update the extension, or the compiler`);
  }

  return Object.freeze(extension);
}
