import type { Expression } from 'typescript';
import type { ExtensionRegistry } from '../registry/extension-registry.model';
import type { ExtensionDirectiveDiagnostic } from './extension-directive-diagnostic.type';
import type { ExtensionProject } from './extension-project.type';

/**
 * What the type-check gives the check of an argument of a directive (`ExtensionDirective.check`).
 */
export type ExtensionDirectiveCheckContext = {
  /**
   * The absolute path of the template.
   */
  readonly templatePath: string;
  /**
   * The text of the template.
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
  /**
   * Finds the value of the argument in the program, where the checker knows its type:
   * `project.checker.getTypeAtLocation(getValueNode()!)`. Its positions are the ones of the code the template is type-checked
   * with, not of the template.
   *
   * @returns The value, `undefined` when the type-check does not read it: a static value the component converts as an
   *   attribute, a node that failed before.
   */
  getValueNode(): Expression | undefined;
  /**
   * Reports a problem of the argument.
   *
   * @param diagnostic - The problem.
   */
  report(diagnostic: ExtensionDirectiveDiagnostic): void;
};
