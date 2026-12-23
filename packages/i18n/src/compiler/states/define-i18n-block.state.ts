import type { ExtensionDefinition, ExtensionNode, ExtensionNodeContext } from '@xaendar/compiler/extension';
import { findMessageDefinitions } from '../utils/message-definitions/message-definitions.utils';
import { findBlockMessage } from '../utils/message-sites/message-sites.utils';
import { readProjectI18n } from '../utils/project-i18n/project-i18n.utils';

/**
 * Where a `@plural` or a `@select` leads to (`editor.definition`): from its head, the keys of its message in the catalog files
 * of the project, the source catalog first.
 *
 * @param node - The block.
 * @param context - Where the cursor is.
 * @returns The definitions, none when the cursor is not on the head, the project has no `i18n` section or no catalog holds the id.
 */
export function defineI18nBlock(node: ExtensionNode, { templatePath, offset, registry }: ExtensionNodeContext): ExtensionDefinition[] | undefined {
  const found = findBlockMessage(node, offset, registry);
  const project = found && readProjectI18n(templatePath);
  return project ? findMessageDefinitions(found!.site.message.id, project, found!.span) : undefined;
}
