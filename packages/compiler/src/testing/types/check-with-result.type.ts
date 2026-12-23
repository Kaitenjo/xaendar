import type { ExtensionDirectiveEditorContext } from '../../extension/types/extension-directive-editor-context.type';
import type { DirectiveArgumentCheck } from '../../type-checker/types/directive-argument-check.type';
import type { CheckWithDiagnostic } from './check-with-diagnostic.type';

/**
 * What `checkWith` found in a template.
 */
export type CheckWithResult = {
  /**
   * The problems, as a build reports them: the ones of the compiler, the type errors no extension replaces, then the ones of
   * the extensions, in the order of the arguments.
   */
  readonly diagnostics: readonly CheckWithDiagnostic[];
  /**
   * The arguments of the directives the extensions know, each one with what they know of its directive: what the functions
   * of an editor take.
   */
  readonly directiveArguments: readonly DirectiveArgumentCheck[];
  /**
   * What the functions of an editor get with an argument, to which `hover` and `definition` add the `offset`.
   */
  readonly context: ExtensionDirectiveEditorContext;
};
