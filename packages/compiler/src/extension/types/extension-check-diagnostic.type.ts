import type { Span } from '../../types/span.type';
import type { ExtensionDiagnostic } from './extension-diagnostic.type';

/**
 * A problem the check of an extension found, as the tools show it.
 */
export type ExtensionCheckDiagnostic = ExtensionDiagnostic & {
  /**
   * The name of the extension.
   */
  readonly extension: string;
  /**
   * The span of the template whose type errors the problem replaces (see `ExtensionDirectiveDiagnostic.replacesTypeErrors`),
   * `undefined` when it replaces none.
   */
  readonly replaces?: Span;
};
