import type { ExtensionRegistry } from '../registry/extension-registry.model';

/**
 * What the editor tells an extension about the place of the element it is asked about (`editor.element`).
 */
export type ExtensionElementContext = {
  /**
   * The absolute path of the template.
   */
  readonly templatePath: string;
  /**
   * The text of the template the element was parsed from.
   */
  readonly source: string;
  /**
   * The offset of the cursor in the template, inside the span of the element.
   */
  readonly offset: number;
  /**
   * The extensions the template was parsed with, which tell what the nodes of an extension hold: what an extension
   * reading the nodes of the template (as `walkTemplate` does) passes on.
   */
  readonly registry: ExtensionRegistry;
};
