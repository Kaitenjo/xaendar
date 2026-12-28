import type { Span } from '../../types/span.type';
import type { ExtensionSemanticTokenModifier } from './extension-semantic-token-modifier.type';
import type { ExtensionSemanticTokenType } from './extension-semantic-token-type.type';

/**
 * A part of a template an extension colors by what it is rather than by how it is written. It lies on one line: the
 * editor takes the length of the span as the one of the token.
 */
export type ExtensionSemanticToken = {
  /**
   * The span of the part, not empty.
   */
  readonly span: Span;
  /**
   * What the part is.
   */
  readonly type: ExtensionSemanticTokenType;
  /**
   * The modifiers of the part, none by default.
   */
  readonly modifiers?: readonly ExtensionSemanticTokenModifier[];
};
