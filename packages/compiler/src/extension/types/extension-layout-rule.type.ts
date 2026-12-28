import type { ExtensionBranch } from './extension-branch.type';
import type { ExtensionParametersMode } from './extension-parameters-mode.type';

/**
 * How the formatter lays out a block of an extension reading its own lexer states, which it cannot read as it reads the
 * ones of the generic lexer: whether the block takes parameters between parentheses, and the blocks that may follow its
 * content, each one laid out like the `@else` of an `@if`.
 */
export type ExtensionLayoutRule = {
  /**
   * Whether the block takes parameters between parentheses, `required` by default.
   */
  parameters?: ExtensionParametersMode;
  /**
   * The blocks that may follow its content, or the ones its braces hold when its `body` is `branches`.
   */
  branches?: readonly Pick<ExtensionBranch, 'keyword' | 'parameters'>[];
  /**
   * What its braces hold, `content` by default (see `ExtensionBlock.body`): the cases of a block of `branches` are laid
   * out one per line, as the ones of a `@switch`.
   */
  body?: 'content' | 'branches';
};
