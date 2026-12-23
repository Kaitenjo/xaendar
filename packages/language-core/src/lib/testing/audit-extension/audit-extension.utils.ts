import { defineExtension, EXTENSION_API_VERSION, type CompilerExtension, type ExtensionEditor } from '@xaendar/compiler';

/**
 * The name of the extension `createAuditExtension` builds, the key of what it keeps in the elements.
 */
export const AUDIT_EXTENSION_NAME = '@acme/audit';

/**
 * Builds a small extension for the specs of the editor functions of the elements: it reserves the attribute `audit`, which
 * it takes out of the attributes of the element, keeping its value and its span in the data of the element, and gives the
 * editor what the spec says.
 *
 * @param editor - What the extension gives the editor.
 * @returns The extension.
 */
export function createAuditExtension(editor?: ExtensionEditor): CompilerExtension {
  return defineExtension({
    name: AUDIT_EXTENSION_NAME,
    apiVersion: EXTENSION_API_VERSION,
    element: {
      names: ['audit'],
      attributes: ({ attributes }) => {
        const attribute = attributes.find(({ name }) => name === 'audit');
        if (!attribute) {
          return undefined;
        }

        attributes.splice(attributes.indexOf(attribute), 1);
        return { label: attribute.value, span: attribute.span };
      }
    },
    editor
  });
}
