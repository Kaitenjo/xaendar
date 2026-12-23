import { Command, Option } from 'commander';
import { extractI18n } from '../../utils/i18n-extract/i18n-extract.utils';
import { runI18nCommand } from '../../utils/i18n-command/i18n-command.utils';

/**
 * Creates and returns the `extract-i18n` command, extracting the messages of the project into its catalogs (see
 * {@link extractI18n}).
 *
 * @returns The configured `extract-i18n` {@link Command} instance ready to be added to the root program.
 */
export function extractI18nCommand(): Command {
  return new Command('extract-i18n')
    .description('Extract the messages of the templates and of the code into the catalog, and check the translations')
    .addOption(new Option('--format <format>', 'The format translations are exchanged in: the catalogs are JSON, "xliff" also writes an XLIFF 2.0 file for each language').choices(['json', 'xliff']).default('json'))
    .option('--check', 'Write nothing and fail when something is wrong or a file is out of date (for CI)', false)
    .option('--clean', 'Remove from the catalogs the translations of messages the project no longer has', false)
    .action(async (options: { format: 'json' | 'xliff', check: boolean, clean: boolean }) => await runI18nCommand(({ config }, i18n, tools) => extractI18n(i18n, config.compilerExtensions, options, tools)));
}
