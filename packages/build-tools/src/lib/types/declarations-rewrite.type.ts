import type { Program } from 'typescript';
import type { DeclarationImports } from './declaration-imports.type';

/**
 * What the rewriting of the paths of the declarations of a library reads and collects (see `emitLibraryDeclarations`).
 */
export type DeclarationsRewrite = {
  /**
   * The program of the library.
   */
  readonly program: Program;
  /**
   * The folder of the entry of the library.
   */
  readonly base: string;
  /**
   * The declaration files of the library (`legacy.d.ts`), by absolute path: TypeScript does not emit them, so the build
   * writes them beside the emitted ones.
   */
  readonly declarationFiles: Set<string>;
  /**
   * What the declarations of each module of the library import, by the absolute path of its source, filled.
   */
  readonly imports: Map<string, DeclarationImports>;
};
