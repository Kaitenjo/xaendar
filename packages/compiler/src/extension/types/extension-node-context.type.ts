import type { ExtensionBranchNode } from '../../parser/types/nodes/extension-branch-node.type';
import type { ExtensionRegistry } from '../registry/extension-registry.model';

/**
 * What the editor tells an extension about the place of its node it is asked about (`editor.hover`, `editor.definition`).
 */
export type ExtensionNodeContext = {
  /**
   * The absolute path of the template.
   */
  readonly templatePath: string;
  /**
   * The text of the template the node was parsed from.
   */
  readonly source: string;
  /**
   * The offset of the cursor in the template, inside the span of the node.
   */
  readonly offset: number;
  /**
   * The extensions the template was parsed with, which tell what the nodes of an extension hold: what an extension reading
   * the nodes of the template (as `walkTemplate` does) passes on.
   */
  readonly registry: ExtensionRegistry;
  /**
   * The block following the content of the node that holds the offset, `undefined` when the offset is in the node itself
   * or in its content.
   */
  readonly branch?: ExtensionBranchNode;
};
