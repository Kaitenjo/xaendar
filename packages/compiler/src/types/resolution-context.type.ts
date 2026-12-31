import type { CompilerOptions } from 'typescript';

/**
 * State shared by every step of a single resolution, e.g. of the whole inheritance chain walked by `extractComponentMembers`.
 */
export type ResolutionContext = {
  /**
   * Compiler options driving how the modules declaring the base classes are resolved.
   */
  readonly compilerOptions: CompilerOptions;
  /**
   * Files read to resolve the inheritance chain, and the ones a missing module of the project would be.
   */
  readonly dependencies: Set<string>;
}
