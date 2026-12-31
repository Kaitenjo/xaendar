import { readHostDirectives, type ComponentMetadata } from '@xaendar/compiler';
import type MagicString from 'magic-string';

/**
 * Installs, at the top of the module of the components of a file, what of `@xaendar/core` only the options they declare
 * need: what applies the host directives (`_enableHostDirectives`) for `hostDirectives`. The bundle of an application
 * whose components declare none holds none of it.
 *
 * @param magicString - The `MagicString` wrapping the code of the file, transpiled by Babel.
 * @param metadatas - The metadata of the components of the file.
 */
export function enableOptionalFeatures(magicString: MagicString, metadatas: Iterable<ComponentMetadata>): void {
  for (const { typescriptNodes: { decorator } } of metadatas) {
    if (readHostDirectives(decorator)?.length) {
      magicString.prepend('import { _enableHostDirectives } from \'@xaendar/core\';\n_enableHostDirectives();\n');
      return;
    }
  }
}
