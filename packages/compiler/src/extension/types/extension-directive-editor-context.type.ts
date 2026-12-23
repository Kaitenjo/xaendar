import type { ExtensionRegistry } from '../registry/extension-registry.model';
import type { ExtensionProject } from './extension-project.type';

/**
 * What the editor tells an extension about the place of the argument it is asked about (`ExtensionDirective.editor`).
 */
export type ExtensionDirectiveEditorContext = {
  /**
   * The absolute path of the template.
   */
  readonly templatePath: string;
  /**
   * The text of the template the argument was parsed from.
   */
  readonly source: string;
  /**
   * The extensions the template is read with.
   */
  readonly registry: ExtensionRegistry;
  /**
   * The TypeScript project of the template.
   */
  readonly project: ExtensionProject;
};
