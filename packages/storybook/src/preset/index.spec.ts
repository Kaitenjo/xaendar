import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { core, staticDirs, viteFinal } from './index';

vi.mock('@xaendar/cli/project', () => ({
  createProjectDescriber: () => async () => ({}),
  createProjectPlugins: () => [{ name: 'xaendar' }]
}));

/**
 * The folder of a project.
 */
let dir: string;

/**
 * The options Storybook gives the preset for it.
 */
let options: { configDir: string };

beforeEach(() => {
  dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-storybook-')));
  options = { configDir: join(dir, '.storybook') };
});

afterEach(() => {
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
    expect(core.builder).toContain('builder-vite');
    expect(core.renderer).toMatch(/^file:.*\/renderer\.js$/);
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
