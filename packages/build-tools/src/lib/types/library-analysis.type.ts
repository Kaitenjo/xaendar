import type { ComponentOrDirectiveMetadata } from '@xaendar/compiler';
import type { LibrarySecondaryEntry } from './library-secondary-entry.type';

/**
 * What the build of a library reads of its sources (see `analyzeLibrary`).
 */
export type LibraryAnalysis = {
  /**
   * The folder of the sources, the one of the entry: the files of the package keep the paths of the modules relative
   * to it.
   */
  readonly base: string;
  /**
   * The name of the entry in the build: its path relative to the base, without extension (`public-api`).
   */
  readonly entry: string;
  /**
   * The entries of the build, by name: the entry of the library, its secondary entries, every module declaring a
   * component or a directive and the others the entries export from, so that each one is a file of its own, which an
   * application imports and a `@defer` loads alone.
   */
  readonly entries: Readonly<Record<string, string>>;
  /**
   * The secondary entries of the package, by the path of its `exports` they take (`./testing`).
   */
  readonly secondaryEntries: Readonly<Record<string, LibrarySecondaryEntry>>;
  /**
   * The modules the entry and the secondary entries export from that declare neither a component nor a directive (a
   * function, a constant, a service), by name.
   */
  readonly reExports: readonly string[];
  /**
   * The modules declaring a component or a directive, by absolute path, mapped to their name in the build.
   */
  readonly modules: ReadonlyMap<string, string>;
  /**
   * What each path of the `exports` of the package exports (the entry, each secondary entry and each module of an
   * exported component or directive): the name of each component and directive, mapped to the key of its declaration
   * (`button/button.xd.component#ButtonComponent`).
   */
  readonly exports: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /**
   * The components and directives the package exports, by the key of their declaration.
   */
  readonly declarations: ReadonlyMap<string, ComponentOrDirectiveMetadata>;
  /**
   * Every selector the library defines, the ones of the directives after `@@`.
   */
  readonly selectors: readonly string[];
  /**
   * Whether the entry runs code of its own when it is evaluated (an import for its side effects, `import './setup'`, a
   * call), which the package lists among its side effects.
   */
  readonly entrySideEffects: boolean;
};
