import { existsSync, readFileSync, unwatchFile, watchFile } from 'node:fs';
import { resolve } from 'node:path';
import type { InlineConfig, Plugin, PluginOption } from 'vite';
import { checkXaendarConfig } from '../xaendar-config/xaendar-config.utils';

/**
 * How often, in milliseconds, the server looks at `xaendar.json`.
 */
const WATCH_INTERVAL = 200;

/**
 * How long, in milliseconds, after a change of `xaendar.json` the server restarts, and between two looks at the requests it
 * is answering: a command (`xd add library`) writes `tsconfig.json` with it, for which Vite reloads the page, and a page
 * loading while the server restarts stays blank.
 */
const SETTLE_DELAY = 500;

/**
 * How long, in milliseconds, the restart waits at most for the requests to end: the one of a stream of events never does.
 */
const SETTLE_LIMIT = 5000;

/**
 * Creates the configuration of the dev server of the project in the working directory, which restarts with new plugins once
 * its `xaendar.json` changes: they read it when they are created, and Vite restarts by itself (a change of its own
 * configuration, of `.env`) with the ones it has. A file that cannot be read, or holds what no command takes, is
 * reported, and the server goes on with the plugins it has.
 *
 * @param createPlugins - Creates the plugins, reading the `xaendar.json`.
 * @returns The configuration, whose plugins are replaced before the server restarts, which reads them again.
 * @throws What creating the plugins throws the first time.
 */
export function createRestartingConfig(createPlugins: () => PluginOption[]): InlineConfig {
  const path = resolve(process.cwd(), 'xaendar.json');
  let content = readContent(path);
  let timer: NodeJS.Timeout | undefined;

  const restart: Plugin = {
    name: 'xaendar:restart',
    configureServer(server) {
      const { logger } = server.config;
      let requests = 0;
      let deadline: number;
      const restartOnceSettled = async (): Promise<void> => {
        if (requests && Date.now() < deadline) {
          timer = setTimeout(restartOnceSettled, SETTLE_DELAY);
          return;
        }

        const next = readContent(path);
        // Removed, as for a moment by a change of branch: the server goes on until the file is written again
        if (next === undefined || next === content) {
          return;
        }

        content = next;
        try {
          checkXaendarConfig(path);
          config.plugins = [...createPlugins(), restart];
        } catch (error) {
          logger.error(`✖  ${(error as Error).message}\nThe dev server goes on with the xaendar.json it had.`, { timestamp: true });
          return;
        }

        logger.info('xaendar.json changed, restarting server...', { clear: true, timestamp: true });
        await server.restart().catch((error: Error) => logger.error(`✖  The dev server did not restart, run xd start again: ${error.message}`, { timestamp: true }));
      };

      server.middlewares.use((_request, response, next) => {
        requests++;
        response.once('close', () => requests--);
        next();
      });
      // N.B. Deliberate: not the watcher of Vite, which forgets a file outside of its root once it is removed, though a change of
      // branch writes it again. The server configured last is the one following it
      unwatchFile(path);
      watchFile(path, { interval: WATCH_INTERVAL, persistent: false }, () => {
        clearTimeout(timer);
        deadline = Date.now() + SETTLE_LIMIT;
        timer = setTimeout(restartOnceSettled, SETTLE_DELAY);
      });
    }
  };
  const config: InlineConfig = { plugins: [...createPlugins(), restart] };
  return config;
}

/**
 * Reads the content of a file.
 *
 * @param path - The path.
 * @returns The content, `undefined` for a file that does not exist.
 */
function readContent(path: string): string | undefined {
  return existsSync(path) ? readFileSync(path, 'utf-8') : undefined;
}
