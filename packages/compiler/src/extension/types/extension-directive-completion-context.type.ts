import type { Span } from '../../types/span.type';
import type { ExtensionDirectivePositionContext } from './extension-directive-position-context.type';

/**
 * Where the value of an argument of a directive is being written, for an extension to propose what completes it
 * (`ExtensionDirectiveEditor.complete`). The template may not compile there: only what is written before the cursor is read.
 */
export type ExtensionDirectiveCompletionContext = ExtensionDirectivePositionContext & {
  /**
   * The tag name of the element the directive is applied to.
   */
  readonly tagName: string;
  /**
   * The selector of the directive, as the template writes it.
   */
  readonly selector: string;
  /**
   * The name of the argument, as it is written.
   */
  readonly argument: string;
  /**
   * The text of the value written so far, up to the cursor.
   */
  readonly text: string;
  /**
   * The span of that text, which a proposal replaces.
   */
  readonly span: Span;
  /**
   * The quote opening the string the text is written in, when the value is an expression; `undefined` for a static value. A
   * proposal holding it must escape it.
   */
  readonly quote: '\'' | '"' | '`' | undefined;
};
