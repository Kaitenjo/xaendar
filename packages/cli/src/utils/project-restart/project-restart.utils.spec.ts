import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { InlineConfig, Plugin, ViteDevServer } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRestartingConfig } from './project-restart.utils';

let projectDir: string;

/**
 * Writes the `xaendar.json` of the project, tells the watcher of a server, and waits until the server read it.
 */
async function change(server: ReturnType<typeof configure>, content: string, event = 'change'): Promise<void> {
  writeFileSync(join(projectDir, 'xaendar.json'), content);
  server.watcher.emit(event, join(projectDir, 'xaendar.json'));
  await vi.advanceTimersByTimeAsync(500);
}

/**
 * Gives the plugins of a configuration to a server, as Vite does when it creates it.
 */
function configure({ plugins }: InlineConfig) {
  const server = {
    config: { logger: { info: vi.fn(), error: vi.fn() } },
    watcher: Object.assign(new EventEmitter(), { add: vi.fn() }),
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
  rmSync(projectDir, { recursive: true, force: true });
});

describe('createRestartingConfig()', () => {
  it('restarts the server with new plugins once xaendar.json changes, or is created', async () => {
    let created = 0;
    const config = createRestartingConfig(() => [{ name: `plugin-${++created}` }]);
    const server = configure(config);

    expect(server.watcher.add).toHaveBeenCalledExactlyOnceWith(join(projectDir, 'xaendar.json'));
    expect(config.plugins).toEqual([{ name: 'plugin-1' }, expect.objectContaining({ name: 'xaendar:restart' })]);

    await change(server, '{ "name": "app" }', 'add');
    expect(config.plugins).toEqual([{ name: 'plugin-2' }, expect.objectContaining({ name: 'xaendar:restart' })]);
    expect(server.config.logger.info).toHaveBeenCalledExactlyOnceWith('xaendar.json changed, restarting server...', { clear: true, timestamp: true });

    await change(server, '{ "name": "app", "customElements": ["sl-*"] }');
    expect(created).toBe(3);
    expect(server.restart).toHaveBeenCalledTimes(2);
  });

  it('does nothing for another file, nor for one saved as it was', async () => {
    writeFileSync(join(projectDir, 'xaendar.json'), '{}');
    const server = configure(createRestartingConfig(() => []));

    await change(server, '{}');
    server.watcher.emit('change', join(projectDir, 'src/main.ts'));

    expect(vi.getTimerCount()).toBe(0);
    expect(server.restart).not.toHaveBeenCalled();
  });

  it('restarts once for a file written many times, half a second after the last', async () => {
    let created = 0;
    const server = configure(createRestartingConfig(() => [{ name: `plugin-${++created}` }]));

    server.watcher.emit('add', join(projectDir, 'xaendar.json'));
    await vi.advanceTimersByTimeAsync(400);
    writeFileSync(join(projectDir, 'xaendar.json'), '{}');
    server.watcher.emit('change', join(projectDir, 'xaendar.json'));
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

    await change(server, '{}');
    await vi.advanceTimersByTimeAsync(1000);
    expect(server.restart).not.toHaveBeenCalled();
    page.emit('close');
    await vi.advanceTimersByTimeAsync(500);
    expect(server.restart).toHaveBeenCalledOnce();

    middleware({}, new EventEmitter(), next);
    await change(server, '{ "customElements": [] }');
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

    await change(server, '{ "customElements": [ }');
    expect(error.mock.lastCall?.[0]).toContain(`✖  Cannot read ${join(projectDir, 'xaendar.json')}: `);
    await change(server, '{ "customElements": "sl-*" }');
    expect(error.mock.lastCall?.[0]).toMatch(/✖ {2}Invalid customElements in .*\nThe dev server goes on with the xaendar\.json it had\.$/s);
    refused = true;
    await change(server, '{}');
    expect(error.mock.lastCall?.[0]).toBe('✖  it is no language of the project\nThe dev server goes on with the xaendar.json it had.');
    expect(config.plugins).toBe(plugins);
    expect(server.restart).not.toHaveBeenCalled();

    refused = false;
    await change(server, '{ "customElements": ["sl-*"] }');
    expect(server.restart).toHaveBeenCalledOnce();
  });

  it('reports a server that does not listen again', async () => {
    const server = configure(createRestartingConfig(() => []));
    server.restart.mockRejectedValue(new Error('Port 4200 is already in use'));

    await change(server, '{}');

    expect(server.config.logger.error).toHaveBeenCalledExactlyOnceWith('✖  The dev server did not restart, run xd start again: Port 4200 is already in use', { timestamp: true });
  });
});
