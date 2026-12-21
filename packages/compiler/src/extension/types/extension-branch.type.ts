import type { ExtensionParametersMode } from './extension-parameters-mode.type';

/**
 * A block an extension declares to follow the content of another one of its blocks, e.g. the `@other` of a `@plural`.
 */
export type ExtensionBranch = {
  /**
   * The keyword, without the `@`: lower case letters, unique among every keyword of the compiler and of the extensions.
   */
  keyword: string;
  /**
   * What the lexer tells the token of the keyword is, the keyword itself by default.
   */
  kind?: string;
  /**
   * Whether it takes parameters between parentheses, `none` by default.
   */
  parameters?: ExtensionParametersMode;
  /**
   * Whether the block may be followed by several of it, which it is not by default.
   */
  repeatable?: boolean;
  /**
   * Whether the block must be followed by one, which it need not by default.
   */
  required?: boolean;
};
