import type { CompileWithDiagnostic } from './compile-with-diagnostic.type';

/**
 * What `compileWith` compiled a template to.
 */
export type CompileWithResult = {
  /**
   * The code of the browser, `undefined` when the template cannot be compiled.
   */
  readonly client?: string;
  /**
   * The code of the server, `undefined` when the template cannot be compiled or no server compiler was given.
   */
  readonly server?: string;
  /**
   * The text of the type-check, `undefined` when the template cannot be parsed.
   */
  readonly typescript?: string;
  /**
   * The problems the stages found: a template that cannot be parsed, a node failing the type-check, a stage failing to
   * generate code. Empty for a template with none.
   */
  readonly diagnostics: readonly CompileWithDiagnostic[];
};
