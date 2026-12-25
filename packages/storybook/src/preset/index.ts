import { createProjectPlugins } from '@xaendar/cli/project';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadConfigFromFile, type UserConfig } from 'vite';
import { createDescriptionsPlugin } from './descriptions-plugin.utils';

/**
 * What the preset reads of the options of Storybook.
 */
type PresetOptions = {
  /**
   * The folder of its configuration, `.storybook`.
   */
  readonly configDir: string;
};

/**
 * A folder Storybook serves as it is.
 */
type StaticDir = string | {
  /**
   * The folder.
   */
  from: string;
  /**
   * The path it is served at.
   */
  to: string;
};

/**
 * What builds the stories and what renders them.
 */
export const core = {
  builder: import.meta.resolve('@storybook/builder-vite'),
  renderer: pathToFileURL(resolve(import.meta.dirname, 'renderer.js')).href
};

/**
 * Adds the plugins of the project to the ones of Storybook, so that the stories are compiled as the application is.
 *
 * @param config - The configuration of Vite Storybook made, the one of the project included.
 * @param options - The options of Storybook.
 * @returns The configuration.
 */
export async function viteFinal(config: UserConfig, options: PresetOptions): Promise<UserConfig> {
  return {
    ...config,
    publicDir: await findPublicDir(options) ?? false,
    plugins: [createProjectPlugins(), createDescriptionsPlugin(), config.plugins]
  };
}

/**
 * Serves the public folder of the project. Storybook looks for it from the folder of the project, while Vite, and so the
 * project, resolves it against its `root` (`src`).
 *
 * @param folders - The folders of the other presets.
 * @param options - The options of Storybook.
 * @returns The folders.
 */
export async function staticDirs(folders: StaticDir[] = [], options: PresetOptions): Promise<StaticDir[]> {
  const publicDir = await findPublicDir(options);
  return publicDir ? folders.concat({ from: publicDir, to: '/' }) : folders;
}

/**
 * Finds the public folder of the project as Vite does.
 *
 * @param options - The options of Storybook.
 * @returns Its path, `undefined` for a project without one.
 */
async function findPublicDir({ configDir }: PresetOptions): Promise<string | undefined> {
  const dir = resolve(configDir, '..');
  const { root = '', publicDir = 'public' } = (await loadConfigFromFile({ command: 'serve', mode: 'development' }, undefined, dir))?.config ?? {};
  const path = publicDir && resolve(dir, root, publicDir);
  return path && existsSync(path) ? path : undefined;
}
