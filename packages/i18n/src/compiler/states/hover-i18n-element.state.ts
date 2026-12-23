import type { ElementNode, ExtensionElementContext, ExtensionHover } from '@xaendar/compiler/extension';
import { describeMessage } from '../utils/message-description/message-description.utils';
import { findElementMessages } from '../utils/message-sites/message-sites.utils';
import { readProjectI18n } from '../utils/project-i18n/project-i18n.utils';

/**
 * What the editor shows on an element holding markers (`editor.element.hover`): on one of its `i18n` or `i18n.<attribute>`
 * attributes the message it marks, on its tag name every message of the element. The message is described with its id, its text
 * in the format of the catalogs, its meaning and description, its placeholders and, when the project has an `i18n` section whose
 * catalogs can be read, its translation in each language.
 *
 * @param element - The element.
 * @param context - Where the cursor is.
 * @returns The hover, `undefined` when the cursor is on neither.
 */
export function hoverI18nElement(element: ElementNode, { templatePath, offset, registry }: ExtensionElementContext): ExtensionHover | undefined {
  const found = findElementMessages(element, offset, registry);
  if (!found) {
    return undefined;
  }

  const project = readProjectI18n(templatePath);
  return { contents: found.sites.map(({ message }) => describeMessage(message, project)).join('\n\n---\n\n'), span: found.span };
}
