/**
 * The error of a project the plugin cannot be configured for, which its user can fix: a compiler extension that cannot be
 * loaded, options given for none, a catalog of the languages that cannot be read. Its message says what is wrong, naming the
 * file or the package, so that a command shows it alone, without the stack of the program.
 */
export class XaendarPluginError extends Error {
  /**
   * Creates the error.
   *
   * @param message - What is wrong, with how to fix it.
   * @param options - The error behind it, if any.
   */
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'XaendarPluginError';
  }
}
