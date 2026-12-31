import { escapeControls } from '@xaendar/internals';

/**
 * The error of a project or of a library that cannot be built as it is written, which its author can fix: a compiler
 * extension that cannot be loaded, options given for none, a catalog of the languages that cannot be read, two components
 * of a library with the same selector. Its message says what is wrong, naming the file or the package, so that a command
 * shows it alone, without the stack of the program, its control characters written as escapes (see `escapeControls`).
 */
export class XaendarPluginError extends Error {
  /**
   * Creates the error.
   *
   * @param message - What is wrong, with how to fix it.
   * @param options - The error behind it, if any.
   */
  constructor(message: string, options?: ErrorOptions) {
    super(escapeControls(message), options);
    this.name = 'XaendarPluginError';
  }
}
