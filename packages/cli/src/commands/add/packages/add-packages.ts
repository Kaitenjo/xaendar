import { addPackages, createProjectWriter, pinPackages } from '../../../utils/project-writer/project-writer.utils';
import { readProject } from '../../../utils/xaendar-config/xaendar-config.utils';

/**
 * The packages of Xaendar an application imports which `xd new` does not always give it, by their name without the scope, each
 * with the others the code using it imports as well: a project has them in its own `package.json`, since pnpm and yarn give it no
 * other. `reactivity` is there for a project updated by hand, whose code took the signals from `@xaendar/core`. The ones that need more than an installation have a command of their own (`xd add pwa`).
 */
export const PROJECT_PACKAGES: ReadonlyMap<string, readonly string[]> = new Map([
  ['common', []],
  ['di', []],
  ['directives', []],
  ['forms', []],
  ['http', ['di']],
  ['i18n', []],
  ['reactivity', []],
  ['router', ['di']],
  ['router-directives', ['di', 'router']],
  ['ssr', ['common']]
]);

/**
 * Adds packages of Xaendar to the project holding the working directory, at the version of the ones it has, and installs them.
 *
 * Exits the process with code `1`, writing nothing, when no `xaendar.json` holds the working directory or a name is none of
 * {@link PROJECT_PACKAGES}.
 *
 * @param names - The names of the packages, with the scope or without: `@xaendar/router`, `router`.
 * @returns A promise resolving once the packages are installed.
 */
export async function addProjectPackages(names: readonly string[]): Promise<void> {
  const project = readProject(process.cwd());
  if (!project) {
    console.error('✖  No xaendar.json found: run xd add inside a project.');
    process.exit(1);
  }

  const folders = new Set<string>();
  for (const name of names) {
    const folder = name.replace(/^@xaendar\//, '');
    const others = PROJECT_PACKAGES.get(folder);
    if (!others) {
      console.error(`✖  xd add does not know "${name}": it adds library, pwa and storybook, each with its own command, and the packages ${[...PROJECT_PACKAGES.keys()].join(', ')}.`);
      process.exit(1);
    }

    [folder, ...others].forEach(added => folders.add(added));
  }

  const packages = Array.from(folders, folder => `@xaendar/${folder}`);
  const writer = createProjectWriter(project.dir);
  const installed = await addPackages(project.dir, writer, { dependencies: pinPackages(packages) });
  if (!writer.written.length) {
    console.log(`✔  Nothing to add: package.json has ${packages.join(', ')}.`);
  } else if (installed) {
    console.log(`✔  Added with the version of the other packages of Xaendar: ${packages.join(', ')}`);
  }
}
