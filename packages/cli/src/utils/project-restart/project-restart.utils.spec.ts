import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, unwatchFile, watchFile, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { createServer, type InlineConfig, type Plugin, type ViteDevServer } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:fs', async importOriginal => ({
  ...await importOriginal<typeof import('node:fs')>(),
  watchFile: vi.fn()
}));

import { createRestartingConfig } from './project-restart.utils';

let projectDir: string;

/**
 * Tells the server configured last that `xaendar.json` changed.
 */
function notify(): void {
  (vi.mocked(watchFile).mock.lastCall as unknown as [string, object, () => void])[2]();
}

/**
 * Writes the `xaendar.json` of the project, tells the server, and waits until it read it.
 */
async function change(content: string): Promise<void> {
  writeFileSync(join(projectDir, 'xaendar.json'), content);
  notify();
  await vi.advanceTimersByTimeAsync(500);
}

/**
 * Gives the plugins of a configuration to a server, as Vite does when it creates it.
 */
function configure({ plugins }: InlineConfig) {
  const server = {
    config: { logger: { info: vi.fn(), error: vi.fn() } },
    middlewares: { use: vi.fn<(middleware: (request: unknown, response: EventEmitter, next: () => void) => void) => void>() },
    restart: vi.fn(async () => undefined)
  };
  const { configureServer } = (plugins as Plugin[]).at(-1)! as { configureServer: (server: ViteDevServer) => void };
  configureServer(server as unknown as ViteDevServer);
  return server;
}

beforeEach(() => {
  vi.useFakeTimers();
  projectDir = mkdtempSync(join(tmpdir(), 'xaendar-restart-'));
  vi.spyOn(process, 'cwd').mockReturnValue(projectDir);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.mocked(watchFile).mockReset();
  rmSync(projectDir, { recursive: true, force: true });
});

describe('createRestartingConfig()', () => {
  it('restarts the server with new plugins once xaendar.json changes, or is created', async () => {
    let created = 0;
    const config = createRestartingConfig(() => [{ name: `plugin-${++created}` }]);
    const server = configure(config);

    expect(watchFile).toHaveBeenCalledExactlyOnceWith(join(projectDir, 'xaendar.json'), { interval: 200, persistent: false }, expect.any(Function));
    expect(config.plugins).toEqual([{ name: 'plugin-1' }, expect.objectContaining({ name: 'xaendar:restart' })]);

    await change('{ "name": "app" }');
    expect(config.plugins).toEqual([{ name: 'plugin-2' }, expect.objectContaining({ name: 'xaendar:restart' })]);
    expect(server.config.logger.info).toHaveBeenCalledExactlyOnceWith('xaendar.json changed, restarting server...', { clear: true, timestamp: true });

    await change('{ "name": "app", "customElements": ["sl-*"] }');
    expect(created).toBe(3);
    expect(server.restart).toHaveBeenCalledTimes(2);
  });

  it('does nothing for a file saved as it was, nor for one removed', async () => {
    writeFileSync(join(projectDir, 'xaendar.json'), '{}');
    const server = configure(createRestartingConfig(() => []));

    await change('{}');
    rmSync(join(projectDir, 'xaendar.json'));
    notify();
    await vi.advanceTimersByTimeAsync(500);

    expect(vi.getTimerCount()).toBe(0);
    expect(server.config.logger.error).not.toHaveBeenCalled();
    expect(server.restart).not.toHaveBeenCalled();
  });

  it.each([
    ['at once', 0],
    ['a moment later', 50],
    ['later', 700]
  ])('follows a file removed and written again %s, next to a .env Vite looks for', async (_when, delay) => {
    vi.useRealTimers();
    const { watchFile: watch } = await vi.importActual<typeof import('node:fs')>('node:fs');
    vi.mocked(watchFile).mockImplementation(watch as typeof watchFile);
    const path = join(projectDir, 'xaendar.json');
    const root = join(projectDir, 'src');
    mkdirSync(root);
    writeFileSync(path, '{}');
    const config = createRestartingConfig(() => []);
    const server = await createServer({ ...config, configFile: false, root, envDir: projectDir, logLevel: 'silent', server: { middlewareMode: true, ws: false } });
    const restart = vi.spyOn(server, 'restart').mockResolvedValue();
    const error = vi.spyOn(server.config.logger, 'error');

    try {
      await setTimeout(500);
      rmSync(path);
      await setTimeout(delay);
      writeFileSync(path, '{ "customElements": [ }');
      await vi.waitFor(() => expect(error).toHaveBeenCalledOnce(), 5000);
      expect(error.mock.lastCall?.[0]).toContain(`✖  Cannot read ${path}: `);
      expect(restart).not.toHaveBeenCalled();

      writeFileSync(path, '{ "customElements": ["sl-*"] }');
      await vi.waitFor(() => expect(restart).toHaveBeenCalledOnce(), 5000);
    } finally {
      unwatchFile(path);
      await server.close();
    }
  }, 15000);

  it('restarts once for a file written many times, half a second after the last', async () => {
    let created = 0;
    const server = configure(createRestartingConfig(() => [{ name: `plugin-${++created}` }]));

    notify();
    await vi.advanceTimersByTimeAsync(400);
    writeFileSync(join(projectDir, 'xaendar.json'), '{}');
    notify();
    await vi.advanceTimersByTimeAsync(400);
    expect(server.restart).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(100);
    expect(created).toBe(2);
    expect(server.restart).toHaveBeenCalledOnce();
  });

  it('waits for the page Vite reloads, for a stream that never ends five seconds at most', async () => {
    const server = configure(createRestartingConfig(() => []));
    const [middleware] = server.middlewares.use.mock.calls[0];
    const page = new EventEmitter();
    const next = vi.fn();
    middleware({}, page, next);
    expect(next).toHaveBeenCalledOnce();

    await change('{}');
    await vi.advanceTimersByTimeAsync(1000);
    expect(server.restart).not.toHaveBeenCalled();
    page.emit('close');
    await vi.advanceTimersByTimeAsync(500);
    expect(server.restart).toHaveBeenCalledOnce();

    middleware({}, new EventEmitter(), next);
    await change('{ "customElements": [] }');
    await vi.advanceTimersByTimeAsync(4000);
    expect(server.restart).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(500);
    expect(server.restart).toHaveBeenCalledTimes(2);
  });

  it('goes on with the plugins it has when the file is wrong, or a plugin refuses it, until it is right', async () => {
    let refused = false;
    const config = createRestartingConfig(() => {
      if (refused) {
        throw new Error('it is no language of the project');
      }

      return [];
    });
    const { plugins } = config;
    const server = configure(config);
    const { error } = server.config.logger;

    await change('{ "customElements": [ }');
    expect(error.mock.lastCall?.[0]).toContain(`✖  Cannot read ${join(projectDir, 'xaendar.json')}: `);
    await change('{ "customElements": "sl-*" }');
    expect(error.mock.lastCall?.[0]).toMatch(/✖ {2}Invalid customElements in .*\nThe dev server goes on with the xaendar\.json it had\.$/s);
    refused = true;
    await change('{}');
    expect(error.mock.lastCall?.[0]).toBe('✖  it is no language of the project\nThe dev server goes on with the xaendar.json it had.');
    expect(config.plugins).toBe(plugins);
    expect(server.restart).not.toHaveBeenCalled();

    refused = false;
    await change('{ "customElements": ["sl-*"] }');
    expect(server.restart).toHaveBeenCalledOnce();
  });

  it('reports a server that does not listen again', async () => {
    const server = configure(createRestartingConfig(() => []));
    server.restart.mockRejectedValue(new Error('Port 4200 is already in use'));

    await change('{}');

    expect(server.config.logger.error).toHaveBeenCalledExactlyOnceWith('✖  The dev server did not restart, run xd start again: Port 4200 is already in use', { timestamp: true });
  });
});
