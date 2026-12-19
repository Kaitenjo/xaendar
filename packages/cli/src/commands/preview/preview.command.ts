import { Command, InvalidArgumentError } from 'commander';
import { preview } from 'vite';
import { createPlugins } from '../../utils/plugins';
import { enterProject, readXaendarConfig } from '../../utils/xaendar-config/xaendar-config.utils';

/**
 * Reads the port given to `--port`.
 *
 * @param value - The value of the option.
 * @returns The port.
 * @throws {InvalidArgumentError} When the value is no port.
 */
function toPort(value: string): number {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new InvalidArgumentError('Give a port, from 1 to 65535.');
  }

  return port;
}

/**
 * The `xd preview` command: serves the build of the browser as a static host does, the files `xd build` and
 * `xd prerender` wrote, to try them before deploying: the page of each route prerendered and the `404.html` for the
 * rest in a project rendered on the server, the root page for every path in any other. A project rendering each request on the server runs its `server.ts` instead (`npm run serve`).
 *
 * @returns The command.
 */
export function previewCommand(): Command {
  return new Command('preview')
    .description('Serve the build of the project, as a static host does')
    .option('-p, --port <port>', 'the port to listen on (4173 by default)', toPort)
    .action(async ({ port }: { readonly port?: number }) => {
      enterProject();
      // A project rendered on the server is served as its prerendered pages are: the page of each folder, its
      // 404.html for the rest; any other one as a single page, its index.html for every path. After the plugins,
      // which leave the pages of the first to the server
      const appType = readXaendarConfig()?.ssr ? 'mpa' : 'spa';
      const server = await preview({
        plugins: [...createPlugins(), { name: 'xd-preview', enforce: 'post', config: () => ({ appType }) }],
        preview: port === undefined ? {} : { port, strictPort: true }
      });

      server.printUrls();
    });
}
