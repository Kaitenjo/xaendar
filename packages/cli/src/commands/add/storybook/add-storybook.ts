import { existsSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { addPackages, createProjectWriter, pinPackages } from '../../../utils/project-writer/project-writer.utils';
import { enterProject, readProjectStyle } from '../../../utils/xaendar-config/xaendar-config.utils';
import { storybookMainTs } from '../templates/storybook-main-ts/storybook-main-ts';
import { storybookPreviewTs } from '../templates/storybook-preview-ts/storybook-preview-ts';
import { storybookTsconfigJson } from '../templates/storybook-tsconfig-json/storybook-tsconfig-json';

/**
 * The version of Storybook `@xaendar/storybook` is written for.
 */
const STORYBOOK_VERSION = '^11.1.0';

/**
 * The folder `storybook build` writes the catalogue to.
 */
const BUILD_FOLDER = 'storybook-static/';

/**
 * Adds Storybook to the project holding the working directory: its configuration in `.storybook`, for the stories next to the
 * components of the project and of its libraries, the scripts `storybook` and `build-storybook`, and its packages, installed.
 *
 * Exits the process with code `1`, writing nothing, when no `xaendar.json` holds the working directory or the project has a
 * `.storybook` already.
 *
 * @returns A promise resolving once the project is written and its packages installed.
 */
export async function addStorybook(): Promise<void> {
  const project = enterProject();
  if (!project) {
    console.error('✖  No xaendar.json found: run xd add storybook inside a project.');
    process.exit(1);
  }

  const { dir, config } = project;
  const folder = resolve(dir, '.storybook');
  if (existsSync(folder)) {
    console.error(`✖  The project has Storybook already: ${folder} exists.`);
    process.exit(1);
  }

  // Imported here alone: the other packages xd add sets up need no Vite
  const { resolveConfig } = await import('vite');
  const { root } = await resolveConfig({}, 'build');
  const toPath = (path: string): string => relative(dir, path).split(sep).join('/');
  const writer = createProjectWriter(dir);
  const libraries = Object.values(config.libs ?? {}).map(library => toPath(resolve(dir, library.root, 'src')));
  // A project whose pages are in its folder keeps the sources in src as well
  writer.write(join(folder, 'main.ts'), storybookMainTs([toPath(root) || 'src', ...libraries]));
  const styles = join(root, `styles.${readProjectStyle(dir)}`);
  writer.write(join(folder, 'preview.ts'), storybookPreviewTs(existsSync(styles) ? toPath(styles) : undefined));
  if (existsSync(join(dir, 'tsconfig.json'))) {
    writer.write(join(folder, 'tsconfig.json'), storybookTsconfigJson());
  }

  const gitignorePath = resolve(dir, '.gitignore');
  const gitignore = existsSync(gitignorePath) ? readFileSync(gitignorePath, 'utf-8') : undefined;
  if (gitignore !== undefined && !gitignore.includes('storybook-static')) {
    writer.write(gitignorePath, `${gitignore.trimEnd()}\n\n# Storybook\n${BUILD_FOLDER}\n`);
  }

  const installed = await addPackages(dir, writer, {
    scripts: { 'build-storybook': 'storybook build', storybook: 'storybook dev -p 6006' },
    devDependencies: { '@storybook/addon-docs': STORYBOOK_VERSION, ...pinPackages(['@xaendar/storybook']), storybook: STORYBOOK_VERSION }
  });

  console.log(`${installed ? '✔  Storybook added' : '●  Files written'}:\n${writer.written.map(path => `   ${path}`).join('\n')}`);
  console.log('●  Write the stories of a component next to it, in <name>.stories.ts: xd generate component writes them from now on. Then run the script storybook.');
}
