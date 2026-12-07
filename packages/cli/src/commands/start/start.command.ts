import { Command } from 'commander';
import { createServer } from 'vite';
import { createPlugins } from '../../utils/plugins';
import { enterProject } from '../../utils/xaendar-config/xaendar-config.utils';

/**
 * Creates and returns the `start` command (alias `s`), starting the dev server of Vite with the plugins of the project
 * (see `createPlugins`), from the folder of the project (see `enterProject`). Once it listens, it prints its addresses,
 * as Vite does: the port of the configuration may be taken, another one then serving the project.
 *
 * @returns The configured `start` {@link Command} instance ready to be added to the root program.
 */
export function startCommand(): Command {
  return new Command('start')
    .alias('s')
    .description('Start the project')
    .action(async () => {
      enterProject();
      const server = await createServer({
        plugins: createPlugins()
      });

      await server.listen();
      server.printUrls();
    });
}
