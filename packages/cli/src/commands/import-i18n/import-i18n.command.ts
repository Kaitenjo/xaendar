import { Command } from 'commander';
import { resolve } from 'node:path';
import { importI18n } from '../../utils/i18n-import/i18n-import.utils';
import { runI18nCommand } from '../../utils/i18n-command/i18n-command.utils';

/**
 * Creates and returns the `import-i18n` command, merging the translations of XLIFF 2.0 files into the catalogs (see
 * {@link importI18n}).
 *
 * @returns The configured `import-i18n` {@link Command} instance ready to be added to the root program.
 */
export function importI18nCommand(): Command {
  return new Command('import-i18n')
    .description('Merge the translations of XLIFF 2.0 files into the catalogs of the languages')
    .argument('<files...>', 'The XLIFF 2.0 files, whose trgLang tells the language each one is for')
    .option('--locale <locale>', 'The language the files are for, in place of their trgLang')
    .action(async (files: string[], options: { locale?: string }) => {
      // The command moves into the folder of the project, which the paths of the files are not relative to
      const paths = files.map(file => resolve(file));
      await runI18nCommand((_project, i18n, tools) => importI18n(i18n, paths, options, tools));
    });
}
