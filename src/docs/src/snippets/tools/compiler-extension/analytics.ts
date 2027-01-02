import {
  defineExtension,
  EXTENSION_API_VERSION,
  walkTemplate,
  type CompilerExtension
} from '@xaendar/compiler/extension';

/**
 * What a project chooses: the word before the name of each of its events.
 */
export type AnalyticsOptions = { readonly prefix: string };

/**
 * Creates the extension with the options of a project: data-event="save" becomes data-event="acme.save".
 */
export function analytics({ prefix }: AnalyticsOptions): CompilerExtension {
  return defineExtension({
    name: '@acme/analytics',
    apiVersion: EXTENSION_API_VERSION,
    transform: (nodes, { registry }) => {
      walkTemplate(nodes, [], {
        attribute: attribute => {
          if (attribute.name === 'data-event' && typeof attribute.value === 'string') {
            attribute.value = `${prefix}.${attribute.value}`;
          }
        }
      }, false, registry);
      return nodes;
    }
  });
}
