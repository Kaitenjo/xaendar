import { declaresHydrateTrigger, readHostDirectives, type ComponentMetadata } from '@xaendar/compiler';
import type MagicString from 'magic-string';

/**
 * Installs, at the top of the module of the components of a file, what of `@xaendar/core` only the options they declare
 * need: what applies the host directives (`_enableHostDirectives`) for `hostDirectives` and, in the browser, what waits
 * for the trigger of the hydration (`_enableHydrateTriggers`) for `ssr: { hydrate }`. The bundle of an application whose
 * components declare none holds none of it.
 *
 * @param magicString - The `MagicString` wrapping the code of the file, transpiled by Babel.
 * @param metadatas - The metadata of the components of the file.
 * @param server - Whether the module is the one of the server, which hydrates nothing.
 */
export function enableOptionalFeatures(magicString: MagicString, metadatas: Iterable<ComponentMetadata>, server: boolean): void {
  const features = new Set<string>();
  for (const { typescriptNodes: { decorator } } of metadatas) {
    if (readHostDirectives(decorator)?.length) {
      features.add('_enableHostDirectives');
    }

    if (!server && declaresHydrateTrigger(decorator)) {
      features.add('_enableHydrateTriggers');
    }
  }

  if (features.size) {
    const names = [...features];
    magicString.prepend(`import { ${names.join(', ')} } from '@xaendar/core';\n${names.map(name => `${name}();\n`).join('')}`);
  }
}
