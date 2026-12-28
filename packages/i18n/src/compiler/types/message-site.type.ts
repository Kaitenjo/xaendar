import type { ElementNode, ExtensionNode, InterpolationNode } from '@xaendar/compiler/extension';
import type { I18nMessage } from './i18n-message.type';

/**
 * A message of a template with where it is and what its placeholders are: the nodes a translation moves (see
 * `collectMessageSites`).
 */
export type MessageSite = {
  /**
   * The message, as `extractMessages` gives it.
   */
  readonly message: I18nMessage;
  /**
   * The text of the message with its whitespace as the template writes it, which is what the template renders without a
   * translation (`I18nMessage.text` is tidied for the catalogs, but in a `<pre>`).
   */
  readonly source: string;
  /**
   * What holds the message: the element whose content or attribute it is, or the block it is.
   */
  readonly owner: ElementNode | ExtensionNode;
  /**
   * The node of each placeholder, by the name of the placeholder in the text of the message: the first interpolation that
   * writes it (the selector of a block, which a branch may not write, is an interpolation of its own), or the element.
   */
  readonly nodes: ReadonlyMap<string, InterpolationNode | ElementNode>;
};
