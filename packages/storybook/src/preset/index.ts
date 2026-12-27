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
 * The configuration of Vite the project wrote.
 */
type ProjectViteConfig = UserConfig & {
  /**
   * The folder of the project, absolute.
   */
  readonly dir: string;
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
 * Adds the plugins of the project to the ones of Storybook, so that the stories are compiled as the application is, and reads the
 * `.env` files where the project has them.
 *
 * @param config - The configuration of Vite Storybook made, the one of the project included.
 * @param options - The options of Storybook.
 * @returns The configuration.
 */
export async function viteFinal(config: UserConfig, options: PresetOptions): Promise<UserConfig> {
  const project = await readViteConfig(options);
  const { dir, root = '', envDir = '' } = project;
  return {
    ...config,
    publicDir: findPublicDir(project) ?? false,
    envDir: envDir === false ? false : resolve(dir, root, envDir),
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
  const publicDir = findPublicDir(await readViteConfig(options));
  return publicDir ? folders.concat({ from: publicDir, to: '/' }) : folders;
}

/**
 * Finds the public folder of the project as Vite does.
 *
 * @param config - The configuration of the project.
 * @returns Its path, `undefined` for a project without one.
 */
function findPublicDir({ dir, root = '', publicDir = 'public' }: ProjectViteConfig): string | undefined {
  const path = publicDir && resolve(dir, root, publicDir);
  return path && existsSync(path) ? path : undefined;
}

/**
 * Reads the configuration of Vite the project wrote: Storybook replaces its `root` with the folder of the project, which the
 * paths relative to it would then start from.
 *
 * @param options - The options of Storybook.
 * @returns The configuration.
 */
async function readViteConfig({ configDir }: PresetOptions): Promise<ProjectViteConfig> {
  const dir = resolve(configDir, '..');
  return { ...(await loadConfigFromFile({ command: 'serve', mode: 'development' }, undefined, dir))?.config, dir };
}
