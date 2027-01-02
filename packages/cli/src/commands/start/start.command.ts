import { Command } from 'commander';
import { createServer } from 'vite';
import { readLocaleOptions, runI18nBuild } from '../../utils/i18n-build/i18n-build.utils';
import { createPlugins } from '../../utils/plugins';
import { createRestartingConfig } from '../../utils/project-restart/project-restart.utils';
import { enterApplication } from '../../utils/xaendar-config/xaendar-config.utils';

/**
 * Creates and returns the `start` command (alias `s`), starting the dev server of Vite with the plugins of the project
 * (see `createPlugins`), from the folder of the project (see `enterApplication`). Once it listens, it prints its addresses,
 * as Vite does: the port of the configuration may be taken, another one then serving the project. It restarts once
 * `xaendar.json` changes (see `createRestartingConfig`).
 *
 * In a project with an `i18n` section in its `xaendar.json` it serves one language, the source one or the one `--locale`
 * gives, with its messages written in the templates, at `/` (no prefix: the `base` is the one of the project); another language
 * is another start. In the mode `runtime` it serves them all, each below its prefix unless `url` is `none`. There, and without
 * the section, `--locale` is an error. `--pseudo` shows the source language with its messages accented, longer and between
 * brackets (see `readLocaleOptions`).
 *
 * @returns The configured `start` {@link Command} instance ready to be added to the root program.
 */
export function startCommand(): Command {
  return new Command('start')
    .alias('s')
    .description('Start the project')
    .option('--locale <tag>', 'In a project with i18n, serve this language, which xaendar.json lists (default: the source language)')
    .option('--pseudo', 'In a project with i18n, show every message accented, longer and in brackets, to find the texts not marked and the ones cut')
    .action(async ({ locale, pseudo }: { readonly locale?: string, readonly pseudo?: boolean }) => {
      enterApplication('start');
      await runI18nBuild(async () => {
        const server = await createServer(createRestartingConfig(() => createPlugins(undefined, readLocaleOptions(locale, pseudo), true)));

        await server.listen();
        server.printUrls();
      });
    });
}
