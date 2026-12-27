import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model'
import type { LexerStateName } from '../lexer-state-name.type'
import { Token } from '../token.type'

/**
 * Context object passed by the Lexer engine to each
 * lexer transition function.
 *
 * This context exposes read-only information about the
 * internal execution state of the lexer, without allowing
 * direct mutation of the engine.
 */
export type LexerTransitionFunctionContext = {
  /**
   * Read-only view of the lexer state stack.
   *
   * The stack represents the execution history of the lexer
   * and is used to support nested or temporary states
   * (e.g. interpolations, embedded expressions, attribute values).
   *
   * Conceptually, the lexer behaves as a Pushdown Automaton (PDA),
   * where this stack allows the engine to return to a previous
   * state after completing a nested transition.
   *
   * The array is ordered from bottom (oldest state)
   * to top (most recent state).
   */
  history: readonly LexerStateName[],
  /**
   * Read-only view of all tokens emitted by the lexer up to this point.
   *
   * This allows transition functions to make decisions based on previously
   * emitted tokens, enabling context-sensitive lexing behavior.
   *
   * Note that this is the list the lexer keeps growing, not a copy: transition functions never mutate it.
   */
  tokens: readonly Token[],
  /**
   * Whether the lexer is in an element whose whitespace is content, such as a `<pre>`: a text there is kept as it is
   * written.
   */
  preformatted?: boolean,
  /**
   * The extensions of the compilation, whose keywords and states the lexer reads besides its own: absent without any.
   */
  registry?: ExtensionRegistry
}
