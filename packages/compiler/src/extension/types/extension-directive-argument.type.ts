import type { Expression } from 'typescript';
import type { Span } from '../../types/span.type';
import type { ExtensionDirectiveUse } from './extension-directive-use.type';

/**
 * An argument written on a directive an extension knows (`to="/users"` in `@@link(to="/users")`): an input of the directive,
 * bound directly or in a branch of a conditional binding (`@@link(@if (admin) { to="/admin" })`), each branch an argument of
 * its own. An event and a name that is no input are not arguments.
 */
export type ExtensionDirectiveArgument = {
  /**
   * The name of the argument: the one the templates bind the input with, its alias if it declares one.
   */
  readonly name: string;
  /**
   * The span of the name.
   */
  readonly nameSpan: Span;
  /**
   * The span of the whole argument, the name and the value.
   */
  readonly span: Span;
  /**
   * The span of the value: the text between the quotes, or the expression without its braces. `undefined` when the argument is
   * written without a value.
   */
  readonly valueSpan: Span | undefined;
  /**
   * The text of a static value (`/users` in `to="/users"`), `undefined` for an expression: the character references are
   * resolved, so it can be shorter than its span.
   */
  readonly text: string | undefined;
  /**
   * The expression of a bound value (`to="{ path() }"`), `undefined` for a static one: for a two-way binding, the call reading
   * the signal. It is parsed from the template, apart
   * from the program: `getTemplateSpan` gives the span of each of its nodes in the template, and
   * `ExtensionDirectiveCheckContext.getValueNode` the same value as the checker knows it.
   */
  readonly expression: Expression | undefined;
  /**
   * Whether the argument is a two-way binding (`[(open)]="opened"`).
   */
  readonly twoWay: boolean;
  /**
   * Whether the argument is written in a branch of a conditional binding of the directive.
   */
  readonly conditional: boolean;
  /**
   * The directive it is written on.
   */
  readonly directive: ExtensionDirectiveUse;
};
