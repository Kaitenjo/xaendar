import type { ComponentMetadata, DirectiveMetadata } from '@xaendar/compiler';

/**
 * The metadata extracted from a file, together with the text they were extracted from.
 */
export type MetadataEntry = {
  /**
   * The text of the file the metadata were extracted from.
   */
  readonly text: string;
  /**
   * The metadata of the components and directives declared in the file, keyed by class name.
   */
  readonly metadatas: ReadonlyMap<string, ComponentMetadata | DirectiveMetadata>;
  /**
   * The normalized paths of the other files the metadata were read from: the ones declaring the base classes of the
   * components and directives (see `findInheritanceFiles`), whose inputs and outputs they inherit.
   */
  readonly dependencies: ReadonlySet<string>;
};
