import { XaendarPluginError } from '@xaendar/build-tools';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { startVitest } from 'vitest/node';

const { PLUGINS, createPlugins, enterProject, readI18nConfig, readXaendarConfig } = vi.hoisted(() => {
  const plugins = [{ name: 'babel' }, { name: 'xaendar' }];
  return { PLUGINS: plugins, createPlugins: vi.fn(() => plugins), enterProject: vi.fn(), readI18nConfig: vi.fn(), readXaendarConfig: vi.fn() };
});

vi.mock('../../utils/plugins', () => ({
  createPlugins
}));

vi.mock('../../utils/xaendar-config/xaendar-config.utils', async importOriginal => ({
  ...await importOriginal<typeof import('../../utils/xaendar-config/xaendar-config.utils')>(),
  enterProject,
  readI18nConfig,
  readXaendarConfig
}));

vi.mock('../../utils/cache-plugin/cache-plugin.utils', () => ({
  findModulesDir: () => '/workspace/node_modules'
}));

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { ViteUserConfig } from 'vitest/config';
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
  config: (config: ViteUserConfig) => ViteUserConfig;
  configureServer: (server: { environments: { client: { hot: { send: (...args: unknown[]) => void } } } }) => void;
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

/**
 * Creates a temporary project, with a folder of its sources, and the given packages in its `node_modules`.
 *
 * @param packages - The names of the packages the project installs.
 * @returns The folder of the project and the folder of its sources.
 */
function createProject(...packages: string[]): { projectDir: string; sourcesDir: string } {
  const projectDir = mkdtempSync(join(tmpdir(), 'xaendar-test-command-'));
  const sourcesDir = join(projectDir, 'src');
  mkdirSync(sourcesDir);
  for (const name of packages) {
    mkdirSync(join(projectDir, 'node_modules', name), { recursive: true });
    writeFileSync(join(projectDir, 'node_modules', name, 'package.json'), `{ "name": "${name}" }`);
  }

  return { projectDir, sourcesDir };
}

/**
 * The temporary projects the specs created, removed after each spec.
 */
const projectDirs = new Array<string>();

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of projectDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

/**
 * Runs the `config` hook of the test plugin on a configuration, which it changes in place.
 *
 * @param plugin - The plugin.
 * @param test - The `test` options of the project, if any.
 * @returns The `test` options the specs run with.
 */
function configureTest(plugin: TestPlugin, test?: ViteUserConfig['test']): ViteUserConfig['test'] {
  const config: ViteUserConfig = { test };
  plugin.config(config);
  return config.test;
}

describe('testCommand()', () => {
  it('registers the "test" command with its "t" alias', () => {
    const command = testCommand();

    expect(command.name()).toBe('test');
    expect(command.aliases()).toContain('t');
  });

  it('runs Vitest with the shared plugins, caching the modules in the node_modules of the project, and exits after a single run', async () => {
    const { runVitest, exit } = createVitest(false);

    await testCommand(runVitest).parseAsync([], { from: 'user' });

    expect(runVitest).toHaveBeenCalledWith(
      [],
      { fsModuleCachePath: FS_MODULE_CACHE_PATH },
      { plugins: [expect.objectContaining({ name: 'xaendar:test' }), ...PLUGINS] }
    );
    expect(exit).toHaveBeenCalledOnce();
    expect(enterProject).toHaveBeenCalledOnce();
  });

  describe('of a project with i18n', () => {
    const I18N = { dir: '/app', sourceLocale: 'en', source: '/app/locale/messages.en.json', locales: { it: '/app/locale/messages.it.json' }, missing: 'error' };

    afterEach(() => {
      readI18nConfig.mockReset();
      process.exitCode = undefined;
    });

    it('compiles the specs in the messages of the code, or with every language in the mode runtime, whatever the URLs and the missing translations', async () => {
      const { runVitest } = createVitest(false);
      readI18nConfig.mockReturnValue({ ...I18N, mode: 'build', url: 'prefix' });
      await testCommand(runVitest).parseAsync([], { from: 'user' });
      expect(createPlugins).toHaveBeenLastCalledWith(undefined, undefined);

      readI18nConfig.mockReturnValue({ ...I18N, mode: 'runtime', url: 'prefix' });
      await testCommand(runVitest).parseAsync([], { from: 'user' });
      expect(createPlugins).toHaveBeenLastCalledWith(undefined, expect.objectContaining({ mode: 'runtime', url: 'none', missing: 'ignore', sourceLocale: 'en' }));
    });

    it('prints a catalog that cannot be read as the error of the command', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const runVitest = vi.fn().mockRejectedValue(new XaendarPluginError('Cannot read locale/messages.it.json')) as unknown as typeof startVitest;

      await testCommand(runVitest).parseAsync([], { from: 'user' });

      expect(error).toHaveBeenCalledExactlyOnceWith('✖  Cannot read locale/messages.it.json');
      expect(process.exitCode).toBe(1);
    });
  });

  it('looks for the specs in the whole workspace, its libraries included, unless the project names their folder', async () => {
    readXaendarConfig.mockReturnValueOnce({ libs: { '@acme/ui': { root: 'libraries/ui' } } });
    const plugin = await runTestPlugin();

    expect(configureTest(plugin)?.dir).toBe(process.cwd());
    expect(configureTest(plugin, { dir: 'specs' })?.dir).toBe('specs');
  });

  it('looks for the specs under the root of Vite when the libs of the project declare no library', async () => {
    readXaendarConfig.mockReturnValueOnce({ libs: {} });

    expect(configureTest(await runTestPlugin())).not.toHaveProperty('dir');
  });

  it('runs the specs in happy-dom, unless the project names another environment', async () => {
    const plugin = await runTestPlugin();

    expect(configureTest(plugin)?.environment).toBe('happy-dom');
    expect(configureTest(plugin, { environment: 'jsdom' })?.environment).toBe('jsdom');
  });

  it('installs the signals before the setup files of the project run', async () => {
    const plugin = await runTestPlugin();

    expect(configureTest(plugin)?.setupFiles).toEqual(['virtual:xaendar-signals-setup']);
    expect(configureTest(plugin, { setupFiles: './test-setup.ts' })?.setupFiles).toEqual(['virtual:xaendar-signals-setup', './test-setup.ts']);
    expect(configureTest(plugin, { setupFiles: ['./dom.ts', './mocks.ts'] })?.setupFiles).toEqual(['virtual:xaendar-signals-setup', './dom.ts', './mocks.ts']);
  });

  it('provides the setup module calling loadSignals() as a virtual module', async () => {
    const setupPlugin = await runTestPlugin();

    expect(setupPlugin!.resolveId('/project/src/virtual:xaendar-signals-setup')).toBe('\0virtual:xaendar-signals-setup');
    expect(setupPlugin!.resolveId('./other')).toBeUndefined();
    expect(setupPlugin!.load('\0virtual:xaendar-signals-setup')).toContain('loadSignals();');
    expect(setupPlugin!.load('./other')).toBeUndefined();
  });

  it('installs nothing but the signals in a project not rendering on the server', async () => {
    readXaendarConfig.mockReturnValueOnce({ name: 'app' });
    const setupPlugin = await runTestPlugin();

    expect(setupPlugin.load('\0virtual:xaendar-signals-setup')).toBe('import { loadSignals } from \'@xaendar/signals\';\n\nloadSignals();');
  });

  it('installs the server DOM after the signals in a spec file without DOM, of a project rendering on the server, before the spec imports core', async () => {
    readXaendarConfig.mockReturnValueOnce({ name: 'app', ssr: { entry: 'src/entry-server' } });
    const setupPlugin = await runTestPlugin();

    expect(setupPlugin.load('\0virtual:xaendar-signals-setup')).toBe([
      'import { loadSignals } from \'@xaendar/signals\';',
      '',
      'loadSignals();',
      'if (typeof document === \'undefined\') {',
      '  (await import(\'@xaendar/ssr/dom\')).loadServerDom();',
      '}'
    ].join('\n'));
  });

  it('provides the setup module by the path Vitest resolved against the root, which browser mode fetches without resolving it', async () => {
    const setupPlugin = await runTestPlugin();

    expect(setupPlugin.load('/project/src/virtual:xaendar-signals-setup')).toContain('loadSignals();');
    expect(setupPlugin.load('/project/src/not-virtual:xaendar-signals-setup')).toBeUndefined();
  });

  it('has Vite optimize @xaendar/signals before the specs when the project installs it, from any of its folders', async () => {
    const { projectDir, sourcesDir } = createProject('@xaendar/signals');
    projectDirs.push(projectDir);
    const plugin = await runTestPlugin();
    vi.spyOn(process, 'cwd').mockReturnValue(sourcesDir);

    expect(plugin.config({}).optimizeDeps).toEqual({ include: ['@xaendar/signals'] });
  });

  it('has Vite optimize @xaendar/signals only, in a project not rendering on the server, even when it installs @xaendar/ssr', async () => {
    const { projectDir } = createProject('@xaendar/signals', '@xaendar/ssr');
    projectDirs.push(projectDir);
    const plugin = await runTestPlugin();
    vi.spyOn(process, 'cwd').mockReturnValue(projectDir);

    expect(plugin.config({}).optimizeDeps).toEqual({ include: ['@xaendar/signals'] });
  });

  it('has Vite optimize @xaendar/ssr and @xaendar/ssr/dom too before the specs of a project rendering on the server, which imports them from the setup and the components', async () => {
    readXaendarConfig.mockReturnValueOnce({ name: 'app', ssr: { entry: 'src/entry-server' } });
    const { projectDir, sourcesDir } = createProject('@xaendar/signals', '@xaendar/ssr');
    projectDirs.push(projectDir);
    const plugin = await runTestPlugin();
    vi.spyOn(process, 'cwd').mockReturnValue(sourcesDir);

    expect(plugin.config({}).optimizeDeps).toEqual({ include: ['@xaendar/signals', '@xaendar/ssr', '@xaendar/ssr/dom'] });
  });

  it('has Vite optimize @xaendar/ssr without @xaendar/signals when only the first is installed, the second led to its sources', async () => {
    readXaendarConfig.mockReturnValueOnce({ name: 'app', ssr: { entry: 'src/entry-server' } });
    const { projectDir } = createProject('@xaendar/ssr');
    projectDirs.push(projectDir);
    const plugin = await runTestPlugin();
    vi.spyOn(process, 'cwd').mockReturnValue(projectDir);

    expect(plugin.config({}).optimizeDeps).toEqual({ include: ['@xaendar/ssr', '@xaendar/ssr/dom'] });
  });

  it('leaves @xaendar/ssr to Vite in a project rendering on the server that does not install it, but leads it to its sources', async () => {
    readXaendarConfig.mockReturnValueOnce({ name: 'app', ssr: { entry: 'src/entry-server' } });
    const { projectDir } = createProject();
    projectDirs.push(projectDir);
    const plugin = await runTestPlugin();
    vi.spyOn(process, 'cwd').mockReturnValue(projectDir);

    expect(plugin.config({}).optimizeDeps).toBeUndefined();
  });

  it('leaves the optimization of the dependencies alone when @xaendar/signals is not installed, but led to its sources', async () => {
    const { projectDir } = createProject();
    projectDirs.push(projectDir);
    const plugin = await runTestPlugin();
    vi.spyOn(process, 'cwd').mockReturnValue(projectDir);

    expect(plugin.config({}).optimizeDeps).toBeUndefined();
  });

  it('puts the attachments of the specs into .vitest/attachments of the project, out of its sources, unless the configuration sets their folder', async () => {
    const { projectDir } = createProject();
    projectDirs.push(projectDir);
    const plugin = await runTestPlugin();
    vi.spyOn(process, 'cwd').mockReturnValue(projectDir);

    expect(configureTest(plugin)?.attachmentsDir).toBe(join(projectDir, '.vitest', 'attachments'));
    expect(configureTest(plugin, { attachmentsDir: 'screenshots' })?.attachmentsDir).toBe('screenshots');
  });

  it('keeps the errors sent to the browser, which the overlay of Vite would show over the specs, and sends the other messages', async () => {
    const plugin = await runTestPlugin();
    const send = vi.fn();
    const server = { environments: { client: { hot: { send } } } };
    plugin.configureServer(server);

    server.environments.client.hot.send({ type: 'error', err: { message: 'Type check failed', stack: '' } });
    server.environments.client.hot.send({ type: 'full-reload' });
    server.environments.client.hot.send('xaendar:event', { id: 1 });

    expect(send.mock.calls).toEqual([[{ type: 'full-reload' }], ['xaendar:event', { id: 1 }]]);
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
