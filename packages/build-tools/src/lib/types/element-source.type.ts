import type { ClassDeclaration, Program, Symbol as TypeScriptSymbol, Type, TypeChecker } from 'typescript';

/**
 * The class of an element of a library, in the program of the library.
 */
export type ElementSource = {
  /**
   * The folder of the entry of the library.
   */
  readonly base: string;
  /**
   * The program of the library.
   */
  readonly program: Program;
  /**
   * The type checker of the program of the library.
   */
  readonly checker: TypeChecker;
  /**
   * The class.
   */
  readonly klass: ClassDeclaration;
  /**
   * The symbol of the class, which its JSDoc is read from.
   */
  readonly symbol: TypeScriptSymbol;
  /**
   * The type of its instances.
   */
  readonly type: Type;
};
