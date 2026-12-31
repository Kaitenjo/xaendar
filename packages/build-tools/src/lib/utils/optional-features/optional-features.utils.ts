import { declaresHostDirectives, declaresHydrateTrigger, type ComponentOrDirectiveMetadata, type WebComponentDecorator } from '@xaendar/compiler';
import type MagicString from 'magic-string';

/**
 * Installs, at the top of the module of the components of a file, what of `@xaendar/core` only the options they declare
 * need: what applies the host directives (`_enableHostDirectives`) for `hostDirectives` and, in the browser, what waits
 * for the trigger of the hydration (`_enableHydrateTriggers`) for `ssr: { hydrate }`. The bundle of an application whose
 * components declare none holds none of it.
 *
 * @param magicString - The `MagicString` wrapping the code of the file, transpiled by Babel.
 * @param decorators - The `@WebComponent` decorators of the file, the ones of the classes a function declares included (see
 *   `getWebComponentDecorators`).
 * @param server - Whether the module is the one of the server, which hydrates nothing.
 */
export function enableOptionalFeatures(magicString: MagicString, decorators: readonly WebComponentDecorator[], server: boolean): void {
  const features = new Set<string>();
  for (let i = 0; i < decorators.length; i++) {
    const decorator = decorators[i];
    if (declaresHostDirectives(decorator)) {
      features.add('_enableHostDirectives');
    }

    if (!server && declaresHydrateTrigger(decorator)) {
      features.add('_enableHydrateTriggers');
    }
  }

  if (features.size) {
    magicString.prepend(installFeatures([...features]));
  }
}

/**
 * Gives the code installing, at the top of the module of a template of the browser, what waits for the trigger of the
 * hydration (`_enableHydrateTriggers`), when a component it imports with `@import lazy` declares one: the module of that
 * component, which installs it too, may arrive once the template has adopted the element the server rendered, whose
 * trigger and events would be lost until then.
 *
 * @param metadatas - The metadata of the components and of the directives the template imports lazily.
 * @returns The code, empty when none declares a trigger. A component of a compiled library may declare one: its manifest
 *   does not tell.
 */
export function enableLazyTriggers(metadatas: readonly ComponentOrDirectiveMetadata[]): string {
  const waits = metadatas.some(metadata => metadata.type === 'component' && (!('typescriptNodes' in metadata) || declaresHydrateTrigger(metadata.typescriptNodes.decorator)));
  return waits ? installFeatures(['_enableHydrateTriggers']) : '';
}

/**
 * Writes the code installing features of `@xaendar/core`.
 *
 * @param names - The names of the functions installing them.
 * @returns The import of the functions and their calls.
 */
function installFeatures(names: readonly string[]): string {
  return `import { ${names.join(', ')} } from '@xaendar/core';\n${names.map(name => `${name}();\n`).join('')}`;
}
