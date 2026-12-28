import type { ElementNode, ExtensionDefinition, ExtensionElementContext } from '@xaendar/compiler/extension';
import { findMessageDefinitions } from '../utils/message-definitions/message-definitions.utils';
import { findElementMessages } from '../utils/message-sites/message-sites.utils';
import { readProjectI18n } from '../utils/project-i18n/project-i18n.utils';

/**
 * Where an element holding markers leads to (`editor.element.definition`): from a marker or the tag name, the keys of the
 * messages it marks in the catalog files of the project, the source catalog first.
 *
 * @param element - The element.
 * @param context - Where the cursor is.
 * @returns The definitions, none when the cursor is on neither, the project has no `i18n` section or no catalog holds the id.
 */
export function defineI18nElement(element: ElementNode, { templatePath, offset, registry }: ExtensionElementContext): ExtensionDefinition[] | undefined {
  const found = findElementMessages(element, offset, registry);
  const project = found && readProjectI18n(templatePath);
  return project ? found!.sites.flatMap(({ message }) => findMessageDefinitions(message.id, project, found!.span)) : undefined;
}
