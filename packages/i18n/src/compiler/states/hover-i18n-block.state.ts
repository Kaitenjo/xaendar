import type { ExtensionHover, ExtensionNode, ExtensionNodeContext } from '@xaendar/compiler/extension';
import { describeMessage } from '../utils/message-description/message-description.utils';
import { findBlockMessage } from '../utils/message-sites/message-sites.utils';
import { readProjectI18n } from '../utils/project-i18n/project-i18n.utils';

/**
 * What the editor shows on the head of a `@plural` or a `@select` (`editor.hover`): the message the block is, described as
 * the hover of an element marked with `i18n` is (see `hoverI18nElement`).
 *
 * @param node - The block.
 * @param context - Where the cursor is.
 * @returns The hover, `undefined` when the cursor is not on the keyword or the parameters of the block.
 */
export function hoverI18nBlock(node: ExtensionNode, { templatePath, offset, registry }: ExtensionNodeContext): ExtensionHover | undefined {
  const found = findBlockMessage(node, offset, registry);
  return found && { contents: describeMessage(found.site.message, readProjectI18n(templatePath)), span: found.span };
}
