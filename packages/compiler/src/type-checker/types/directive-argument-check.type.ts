import type { ExtensionDirectiveArgument } from '../../extension/types/extension-directive-argument.type';
import type { ExtensionDirectiveEntry } from '../../extension/types/extension-directive-entry.type';

/**
 * An argument of a directive the compiler extensions know, which they check once TypeScript reads the type-check code (see
 * `checkDirectiveArguments`).
 */
export type DirectiveArgumentCheck = {
  /**
   * The argument.
   */
  readonly argument: ExtensionDirectiveArgument;
  /**
   * What the extensions know of its directive, one entry for each extension.
   */
  readonly entries: readonly ExtensionDirectiveEntry[];
};
