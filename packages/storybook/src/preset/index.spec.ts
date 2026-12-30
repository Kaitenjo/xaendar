import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { core, staticDirs, viteFinal } from './index';

vi.mock('@xaendar/cli/project', () => ({
  createProjectDescriber: () => async () => ({}),
  createProjectPlugins: () => [{ name: 'xaendar' }],
  findXaendarConfigPath: (from: string) => [join(from, 'xaendar.json'), join(from, '../xaendar.json')].find(path => existsSync(path))
}));

/**
 * The folder of a project.
 */
let dir: string;

/**
 * The options Storybook gives the preset for it.
 */
let options: { configDir: string };

const cwd = process.cwd();

beforeEach(() => {
  dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-storybook-')));
  options = { configDir: join(dir, '.storybook') };
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  process.chdir(cwd);
  rmSync(dir, { recursive: true, force: true });
});

/**
 * Writes the configuration of Vite of the project.
 *
 * @param config - The configuration.
 */
const writeViteConfig = (config: object): void => writeFileSync(join(dir, 'vite.config.mjs'), `export default ${JSON.stringify(config)};`);

describe('core', () => {
  it('builds with Vite and renders with this package', () => {
    expect(core({ disableTelemetry: true } as object, options)).toEqual({
      disableTelemetry: true,
      builder: expect.stringContaining('builder-vite'),
      renderer: expect.stringMatching(/^file:.*\/renderer\.js$/)
    });
  });

  it('works in the folder of the project, whichever one the command runs in', () => {
    vi.stubEnv('VITEST', undefined);
    core(undefined, options);

    expect(process.cwd()).toBe(dir);

    // The configuration may be further within the project
    mkdirSync(join(dir, 'config'));
    writeFileSync(join(dir, 'xaendar.json'), '{}');
    process.chdir(tmpdir());
    core(undefined, { configDir: join(dir, 'config/storybook') });

    expect(process.cwd()).toBe(dir);

    const chdir = vi.spyOn(process, 'chdir');
    core(undefined, options);

    expect(chdir).not.toHaveBeenCalled();
  });

  it('leaves Vitest, which runs the other projects of a workspace too, in its folder', () => {
    core(undefined, options);

    expect(process.cwd()).toBe(cwd);
  });
});

describe('viteFinal()', () => {
  it('puts the plugins of the project before the ones of Storybook', async () => {
    const config = await viteFinal({ base: './', plugins: [{ name: 'storybook' }] }, options);

    expect(config.base).toBe('./');
    expect((config.plugins!.flat() as Plugin[]).map(({ name }) => name)).toEqual(['xaendar', 'xaendar:storybook-descriptions', 'storybook']);
    expect(config.publicDir).toBe(false);
  });

  it.each([
    [{ root: 'src', envDir: '..' }, ''],
    [{ root: 'src' }, 'src'],
    [{}, '']
  ])('reads the .env files where Vite does with %j', async (config, folder) => {
    writeViteConfig(config);

    expect((await viteFinal({}, options)).envDir).toBe(join(dir, folder));
  });

  it('reads no .env file when the project says so', async () => {
    writeViteConfig({ envDir: false });

    expect((await viteFinal({}, options)).envDir).toBe(false);
  });
});

describe('staticDirs()', () => {
  it('serves the public folder the configuration of Vite names, from its root', async () => {
    mkdirSync(join(dir, 'public'));
    writeViteConfig({ root: 'src', publicDir: '../public' });

    await expect(staticDirs(['assets'], options)).resolves.toEqual(['assets', { from: join(dir, 'public'), to: '/' }]);
    expect((await viteFinal({}, options)).publicDir).toBe(join(dir, 'public'));
  });

  it('serves the one Vite looks for without a configuration', async () => {
    mkdirSync(join(dir, 'public'));

    await expect(staticDirs(undefined, options)).resolves.toEqual([{ from: join(dir, 'public'), to: '/' }]);
  });

  it('serves none when the project has none', async () => {
    writeViteConfig({ publicDir: false });

    await expect(staticDirs(undefined, options)).resolves.toEqual([]);
  });
});
