import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { startVitest } from 'vitest/node';

const { PLUGINS, enterProject, readXaendarConfig } = vi.hoisted(() => ({ PLUGINS: [{ name: 'babel' }, { name: 'xaendar' }], enterProject: vi.fn(), readXaendarConfig: vi.fn() }));

vi.mock('../../utils/plugins', () => ({
  createPlugins: () => PLUGINS
}));

vi.mock('../../utils/xaendar-config/xaendar-config.utils', async importOriginal => ({
  ...await importOriginal<typeof import('../../utils/xaendar-config/xaendar-config.utils')>(),
  enterProject,
  readXaendarConfig
}));

vi.mock('../../utils/cache-plugin/cache-plugin.utils', () => ({
  findModulesDir: () => '/workspace/node_modules'
}));

import { resolve } from 'node:path';
import { testCommand } from './test.command';

/**
 * The directory of the module cache of Vitest, in the node_modules of the project.
 */
const FS_MODULE_CACHE_PATH = resolve('/workspace/node_modules', '.vitest-cache');

/**
 * Builds a fake `startVitest`, resolving to a Vitest instance that keeps running or not.
 *
 * @param keepServer - Whether Vitest runs in watch mode.
 * @returns The fake and the `exit` method of the instance it resolves to.
 */
function createVitest(keepServer: boolean) {
  const exit = vi.fn().mockResolvedValue(undefined);
  const runVitest = vi.fn().mockResolvedValue({ shouldKeepServer: () => keepServer, exit });

  return { runVitest: runVitest as unknown as typeof startVitest, exit };
}

/**
 * The members of the test plugin the specs call.
 */
type TestPlugin = {
  resolveId: (id: string) => string | undefined;
  load: (id: string) => string | undefined;
  configureVitest: (context: { defineCacheKeyGenerator: (generator: (context: { id: string }) => string | false | undefined) => void }) => void;
};

/**
 * Runs the command and returns the test plugin it passes to Vitest.
 *
 * @returns The plugin.
 */
async function runTestPlugin(): Promise<TestPlugin> {
  const { runVitest } = createVitest(false);
  await testCommand(runVitest).parseAsync([], { from: 'user' });
  const { plugins } = vi.mocked(runVitest).mock.calls[0]![2] as unknown as { plugins: TestPlugin[] };

  return plugins[0]!;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('testCommand()', () => {
  it('registers the "test" command with its "t" alias', () => {
    const command = testCommand();

    expect(command.name()).toBe('test');
    expect(command.aliases()).toContain('t');
  });

  it('runs Vitest with the shared plugins, in a DOM environment installing the signals first, caching the modules in the node_modules of the project, and exits after a single run', async () => {
    const { runVitest, exit } = createVitest(false);

    await testCommand(runVitest).parseAsync([], { from: 'user' });

    expect(runVitest).toHaveBeenCalledWith(
      [],
      { environment: 'happy-dom', setupFiles: ['virtual:xaendar-signals-setup'], fsModuleCachePath: FS_MODULE_CACHE_PATH },
      { plugins: [expect.objectContaining({ name: 'xaendar:test' }), ...PLUGINS] }
    );
    expect(exit).toHaveBeenCalledOnce();
    expect(enterProject).toHaveBeenCalledOnce();
  });

  it('looks for the specs in the whole workspace, its libraries included', async () => {
    const { runVitest } = createVitest(false);
    readXaendarConfig.mockReturnValueOnce({ libs: { '@acme/ui': { root: 'libraries/ui' } } });

    await testCommand(runVitest).parseAsync([], { from: 'user' });

    expect(runVitest).toHaveBeenCalledWith([], { environment: 'happy-dom', setupFiles: ['virtual:xaendar-signals-setup'], fsModuleCachePath: FS_MODULE_CACHE_PATH, dir: process.cwd() }, expect.anything());
  });

  it('looks for the specs under the root of Vite when the libs of the project declare no library', async () => {
    const { runVitest } = createVitest(false);
    readXaendarConfig.mockReturnValueOnce({ libs: {} });

    await testCommand(runVitest).parseAsync([], { from: 'user' });

    expect(runVitest).toHaveBeenCalledWith([], { environment: 'happy-dom', setupFiles: ['virtual:xaendar-signals-setup'], fsModuleCachePath: FS_MODULE_CACHE_PATH }, expect.anything());
  });

  it('provides the setup module calling loadSignals() as a virtual module', async () => {
    const setupPlugin = await runTestPlugin();

    expect(setupPlugin!.resolveId('/project/src/virtual:xaendar-signals-setup')).toBe('\0virtual:xaendar-signals-setup');
    expect(setupPlugin!.resolveId('./other')).toBeUndefined();
    expect(setupPlugin!.load('\0virtual:xaendar-signals-setup')).toContain('loadSignals();');
    expect(setupPlugin!.load('./other')).toBeUndefined();
  });

  it('keeps the components and the virtual modules of the Xaendar plugin out of the module cache of Vitest', async () => {
    const plugin = await runTestPlugin();
    const generators = new Array<(context: { id: string }) => string | false | undefined>();
    plugin.configureVitest({ defineCacheKeyGenerator: generator => generators.push(generator) });

    expect(generators).toHaveLength(1);
    expect(generators[0]!({ id: '/project/src/card/card.xd.component.ts' })).toBe(false);
    expect(generators[0]!({ id: '/project/src/card/card.xd.component.ts?v=1' })).toBe(false);
    expect(generators[0]!({ id: '\0virtual:xaendar-template:/project/src/card/card.xd.component.html?signals=count' })).toBe(false);
    expect(generators[0]!({ id: '/project/src/card/card.store.ts' })).toBeUndefined();
  });

  it('keeps Vitest running in watch mode', async () => {
    const { runVitest, exit } = createVitest(true);

    await testCommand(runVitest).parseAsync([], { from: 'user' });

    expect(exit).not.toHaveBeenCalled();
  });
});
