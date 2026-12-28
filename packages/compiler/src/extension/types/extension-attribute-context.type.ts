import type { Span } from '../../types/span.type';
import type { ExtensionRegistry } from '../registry/extension-registry.model';

/**
 * Where an attribute is being written in the opening tag of an element, for the extensions to propose what completes it
 * (`ExtensionEditor.attributes`).
 */
export type ExtensionAttributeContext = {
  /**
   * The absolute path of the template.
   */
  readonly templatePath: string;
  /**
   * The text of the template.
   */
  readonly source: string;
  /**
   * The offset of the cursor in the template.
   */
  readonly offset: number;
  /**
   * The tag name of the element.
   */
  readonly tagName: string;
  /**
   * The names of the attributes written in the tag, as they are written: the ones before the cursor, and the ones after it
   * when the tag can be read to its end.
   */
  readonly attributes: readonly string[];
  /**
   * The name of the attribute whose value is being written, `undefined` while the name itself is.
   */
  readonly attribute?: string;
  /**
   * The span of the part written so far, the name or the text of the value, empty when nothing is written yet.
   */
  readonly span: Span;
  /**
   * The extensions the template is read with.
   */
  readonly registry: ExtensionRegistry;
};
