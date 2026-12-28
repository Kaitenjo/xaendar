import type { ASTNode } from '../../parser/types/ast.type';
import type { ExtensionRegistry } from '../registry/extension-registry.model';

/**
 * The template an extension looks for problems in (`ExtensionEditor.diagnostics`), once it was parsed and type-checked.
 */
export type ExtensionDiagnosticsContext = {
  /**
   * The absolute path of the template.
   */
  readonly templatePath: string;
  /**
   * The text of the template.
   */
  readonly source: string;
  /**
   * The top-level nodes of the template.
   */
  readonly ast: readonly ASTNode[];
  /**
   * The extensions the template was parsed with.
   */
  readonly registry: ExtensionRegistry;
};
