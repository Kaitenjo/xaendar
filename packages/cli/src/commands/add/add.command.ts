import { Command } from 'commander';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createDirectory } from '../../utils/directory/directory.utils';
import { addLibraryPaths, addLibraryToConfig, getLibraryPaths, hasLibraryPaths, LIBRARIES_FOLDER, toWorkspaceLibrary } from '../../utils/library/library.utils';
import { checkProjectVersion } from '../../utils/project-version/project-version.utils';
import { createFiles } from '../../utils/scaffold/scaffold.utils';
import { hasStorybook, isWorkspace, readProject, readProjectStyle } from '../../utils/xaendar-config/xaendar-config.utils';
import { buildLibraryStructure } from '../generate/library/library-structure/library-structure';
import { readCliVersion } from '../new/structure/structure';
import { addProjectPackages, PROJECT_PACKAGES } from './packages/add-packages';
import { addPwa } from './pwa/add-pwa';
import { addStorybook } from './storybook/add-storybook';

/**
 * Creates and returns the `add` command (alias `a`), adding building blocks to a project: a library, what a subcommand sets
 * up, or packages of Xaendar by their names (`xd add router http`, see {@link addProjectPackages}). Each writes the version of the
 * CLI that runs, so the project must have it (see `checkProjectVersion`).
 *
 * @returns The configured `add` {@link Command} instance ready to be added to the root program.
 */
export function addCommand(): Command {
  return new Command('add')
    .alias('a')
    .description('Add Xaendar building blocks to the project')
    .argument('[packages...]', `Packages to install with the version of the other ones: ${[...PROJECT_PACKAGES.keys()].join(', ')}`)
    // Before the action of each subcommand too, which finds out by itself that it runs outside of a project
    .hook('preAction', () => {
      const project = readProject(process.cwd());
      if (project) {
        checkProjectVersion(project.dir);
      }
    })
    .action((names: string[], _options: object, command: Command) => names.length ? addProjectPackages(names) : command.help({ error: true }))
    .addCommand(
      new Command('library')
        .alias('l')
        .argument('<name>', 'Name of the package of the library (@acme/ui), its folder being the name without the scope')
        .option('--ssr', 'Compile the library for the server too')
        .description('Add a library to the workspace, in libraries/<folder>, declared in the libs of its xaendar.json')
        .action((name: string, options: { ssr?: boolean }) => addLibrary(name, options))
    )
    .addCommand(
      new Command('pwa')
        .description('Make the project installable and usable offline: a web app manifest and a service worker')
        .action(addPwa)
    )
    .addCommand(
      new Command('storybook')
        .description('Add Storybook, a catalogue of the components of the project in their states')
        .action(addStorybook)
    );
}

/**
 * Adds a library to the workspace holding the working directory: its folder, `libraries/<folder>`, with its sources and
 * its example component, its entry in the `libs` of `xaendar.json`, and the `paths` of `tsconfig.json` leading the name of
 * its package to its sources. A project without `libs` becomes a workspace, whose `xd build` builds the libraries too: the
 * command says so. With Storybook in the project it tells the line `.storybook/main.ts` needs, a file of the project which it
 * does not rewrite.
 *
 * Exits the process with code `1`, writing nothing, when no `xaendar.json` holds the working directory, when the name is
 * not valid or the workspace has a library of that name or folder already, or when `tsconfig.json` cannot be read as
 * plain JSON (comments, trailing commas) and lacks the paths of the library: added by hand, they let the command go on,
 * leaving the file as it is.
 *
 * @param name - The name of the package of the library.
 * @param options - Whether the library renders on the server.
 */
function addLibrary(name: string, options: { ssr?: boolean }): void {
  const project = readProject(process.cwd());
  if (!project) {
    console.error('✖  No xaendar.json found: run xd add library inside a project, or create a workspace with xd generate library.');
    process.exit(1);
  }

  const library = toWorkspaceLibrary(name, !!options.ssr);
  const root = resolve(project.dir, LIBRARIES_FOLDER, library.folder);
  // By its own name: a library may be named like a member every object inherits (`constructor`)
  if ((project.config.libs && Object.hasOwn(project.config.libs, name)) || existsSync(root)) {
    console.error(`✖  The workspace has a library "${name}" already, or a folder ${root}.`);
    process.exit(1);
  }

  const tsconfigPath = resolve(project.dir, 'tsconfig.json');
  const tsconfigText = readFileSync(tsconfigPath, 'utf-8');
  let tsconfig: string | undefined;
  try {
    tsconfig = addLibraryPaths(tsconfigText, library);
  } catch {
    // Paths added by hand to a file holding comments, which a rewrite would lose: the file stays as it is
    if (!hasLibraryPaths(tsconfigText, library)) {
      console.error(`✖  Cannot add the paths of "${name}" to ${tsconfigPath}, which cannot be read as plain JSON: add them to its compilerOptions.paths by hand, then run the command again.\n${JSON.stringify(getLibraryPaths(library), null, 2)}`);
      process.exit(1);
    }
  }

  const config = addLibraryToConfig(readFileSync(project.configPath, 'utf-8'), library);
  // Read before anything is written: a folder left behind by a command that failed would refuse the next one
  const style = readProjectStyle(project.dir);
  createDirectory(root);
  createFiles(buildLibraryStructure(library, readCliVersion()), root, style);
  writeFileSync(project.configPath, config, 'utf-8');
  if (tsconfig !== undefined) {
    writeFileSync(tsconfigPath, tsconfig, 'utf-8');
  }

  console.log(`✔  Library "${name}" added in ${root}`);
  if (!isWorkspace(project.config)) {
    console.log(`●  xd build now builds the application, then its libraries: xd build --app builds the application alone, xd build ${library.folder} the library.`);
  }

  if (hasStorybook(project.dir)) {
    console.log(`●  Add '../${LIBRARIES_FOLDER}/${library.folder}/src/**/*.stories.ts' to the stories of .storybook/main.ts: Storybook shows the stories of the library only then.`);
  }
}
