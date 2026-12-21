import type { Span } from '../../types/span.type';

/**
 * Where a part of a node of an extension is defined: a span of a file, or of the template itself. The same as for the
 * parts of the compiler.
 */
export type ExtensionDefinition = {
  /**
   * The absolute path of the file.
   */
  readonly fileName: string;
  /**
   * The span of the definition in the file.
   */
  readonly span: Span;
  /**
   * The whole span of the template the definition was requested from, when it is longer than the word under the cursor.
   */
  readonly origin?: Span;
};
