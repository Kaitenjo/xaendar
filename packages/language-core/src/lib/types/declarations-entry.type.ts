import type { DeclarationSummary } from './declaration-summary.type';
import type { MetadataEntry } from './metadata-entry.type';

/**
 * The components and directives found in a file while looking for the ones of a project, together with the files of the
 * base classes they were read from.
 */
export type DeclarationsEntry = Pick<MetadataEntry, 'dependencies'> & {
  /**
   * The version of the text they were read from (see `readDocumentVersion`).
   */
  readonly version: string | undefined;
  /**
   * The components and directives declared in the file, keyed by class name.
   */
  readonly summaries: ReadonlyMap<string, DeclarationSummary>;
};
