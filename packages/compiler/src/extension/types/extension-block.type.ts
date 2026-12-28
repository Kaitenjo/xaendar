import type { ExtensionBranch } from './extension-branch.type';
import type { ExtensionParametersMode } from './extension-parameters-mode.type';

/**
 * A block an extension declares, written `@keyword (parameters) { … }` in the content of a template, among the bindings of
 * a tag too when the extension says so: the generic lexer and parser read it into an `ExtensionNode` (see
 * `parseExtensionBlock`), or the lexer state it names and the parser function of its kind read it as the extension wants.
 */
export type ExtensionBlock = {
  /**
   * The keyword, without the `@`: lower case letters, unique among every keyword of the compiler and of the extensions.
   */
  keyword: string;
  /**
   * The kind of the node the block parses into, the keyword itself by default: the stages of the extension (type-check,
   * generators, walk, usage) are keyed by it.
   */
  kind?: string;
  /**
   * Whether it takes parameters between parentheses, `required` by default.
   */
  parameters?: ExtensionParametersMode;
  /**
   * The blocks that may follow its content, the generic parser reading them into `ExtensionNode.branches`, or the ones its
   * braces hold when its `body` is `branches`.
   */
  branches?: readonly ExtensionBranch[];
  /**
   * What its braces hold, `content` by default: the content of the block, the `branches` following it, or, as a
   * `@switch` holds its cases, only `branches`, between the braces, in any order: the node has no content, and the
   * `@case (value) { … }` of the compiler can be one of them (declare `{ keyword: 'case', parameters: 'required',
   * repeatable: true }`: its values are the parameters of the branch). A block of `branches` takes its parameters.
   */
  body?: 'content' | 'branches';
  /**
   * The name of the lexer state of the extension (a key of `ExtensionLexer.states`) reading what follows the keyword
   * instead of the generic lexer, which then emits the tokens its parser function reads.
   */
  state?: string;
};
