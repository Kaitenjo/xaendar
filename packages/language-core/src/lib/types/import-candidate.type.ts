import type { DeclarationSummary } from './declaration-summary.type';

/**
 * A component or directive a template could import.
 */
export type ImportCandidate = {
  /**
   * The path of the file declaring it.
   */
  readonly fileName: string;
  /**
   * What was read of it.
   */
  readonly metadata: DeclarationSummary;
};
