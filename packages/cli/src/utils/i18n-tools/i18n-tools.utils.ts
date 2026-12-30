import type { I18nTools } from '../../types/i18n-tools.type';

/**
 * The error of a command of the messages that its user can fix: it is printed as the message of the command, without the stack
 * of the program.
 */
export class I18nCommandError extends Error {
  /**
   * Creates the error.
   *
   * @param message - What is wrong, with how to fix it.
   * @param options - The error behind it, if any.
   */
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'I18nCommandError';
  }
}

/**
 * Loads the tools of the messages (`@xaendar/i18n/compiler`: `extractMessages`, `extractCodeMessages`, `checkTranslation`,
 * `toXliff`…) from the package the project installs, found from its folder as the compiler finds its extension: its module
 * is the one `xaendar.compilerExtension` of its `package.json` names, which is the one `@xaendar/i18n/compiler` leads to.
 * The CLI depends on no package of the messages: the project that has none is told to install it, and one that has gets the
 * version it builds with.
 *
 * @param dir - The folder of the project.
 * @returns The module.
 * @throws An {@link I18nCommandError} when the package is not installed or its module cannot be imported.
 */
export async function loadI18nTools(dir: string): Promise<I18nTools> {
  // Imported here alone: `xd new` and `xd generate` read this module too, and need no compiler
  const { findCompilerExtensionEntry, importExtensionModule } = await import('@xaendar/compiler');
  let entry: ReturnType<typeof findCompilerExtensionEntry>;
  try {
    entry = findCompilerExtensionEntry(dir, '@xaendar/i18n');
  } catch (error) {
    throw new I18nCommandError(`Cannot read @xaendar/i18n: ${(error as Error).message}`, { cause: error });
  }

  if (!entry) {
    throw new I18nCommandError('@xaendar/i18n is not installed in this project: the messages are extracted with it. Install it with "xd add i18n".');
  }

  try {
    return await importExtensionModule(entry, dir) as I18nTools;
  } catch (error) {
    throw new I18nCommandError(`Cannot load @xaendar/i18n, ${entry.file}: ${(error as Error).message}`, { cause: error });
  }
}
