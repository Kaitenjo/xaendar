import type { CssVariableDeclaration } from './css-variable-declaration.type';

/**
 * A declaration of a custom property, with the stylesheet holding it.
 */
export type LocatedDeclaration = CssVariableDeclaration & {
  /**
   * The path of the file.
   */
  readonly path: string;
};
