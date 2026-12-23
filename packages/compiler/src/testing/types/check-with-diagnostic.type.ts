import type { CompileWithDiagnostic } from './compile-with-diagnostic.type';

/**
 * A problem `checkWith` or `checkModuleWith` found.
 */
export type CheckWithDiagnostic = CompileWithDiagnostic & {
  /**
   * How serious it is: every problem of the compiler and of TypeScript is an error.
   */
  readonly severity: 'error' | 'warning';
  /**
   * The name of the extension reporting it, `undefined` for one of the compiler or of TypeScript.
   */
  readonly extension?: string;
};
