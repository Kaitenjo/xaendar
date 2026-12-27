import type { DeclarationSummary } from './declaration-summary.type';
import type { MetadataEntry } from './metadata-entry.type';

/**
 * The components and directives found in a file while looking for the ones of a project, together with the text and the
 * files they were read from.
 */
export type DeclarationsEntry = Pick<MetadataEntry, 'text' | 'dependencies'> & {
  /**
   * The components and directives declared in the file, keyed by class name.
   */
  readonly summaries: ReadonlyMap<string, DeclarationSummary>;
};
