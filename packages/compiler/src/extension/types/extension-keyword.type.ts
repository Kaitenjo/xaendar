import type { ExtensionParametersMode } from './extension-parameters-mode.type';

/**
 * A keyword an extension declares, as the registry keeps it for the lexer and the parser.
 */
export type ExtensionKeyword = {
  /**
   * The name of the extension.
   */
  extension: string;
  /**
   * The keyword, without the `@`.
   */
  keyword: string;
  /**
   * The kind of the token the lexer emits for it.
   */
  kind: string;
  /**
   * Whether it is the keyword of a block or of a branch following the content of a block.
   */
  role: 'block' | 'branch';
  /**
   * Whether it takes parameters between parentheses.
   */
  parameters: ExtensionParametersMode;
  /**
   * The qualified name of the lexer state reading what follows it, if the extension gives one.
   */
  state?: string;
  /**
   * The kinds of the blocks a branch belongs to: one, or more when several blocks of the extension declare the same
   * branch (an `@other` of a `@plural` and of a `@select`).
   */
  parents?: string[];
};
