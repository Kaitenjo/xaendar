import { Command, Option } from 'commander';
import { assertOutDirsApart, buildLibraries } from '../../utils/build-libraries/build-libraries.utils';
import { buildLocales } from '../../utils/build-project/build-project.utils';
import { runI18nBuild } from '../../utils/i18n-build/i18n-build.utils';
import { enterApplication, enterProject, isWorkspace } from '../../utils/xaendar-config/xaendar-config.utils';

/**
 * The options of the `build` command.
 */
type BuildCommandOptions = {
  /**
   * Whether only the application of a workspace is built.
   */
  app?: boolean;
  /**
   * Whether only the libraries of a workspace are built.
   */
  libs?: boolean;
  /**
   * Whether the build tells what keeps each interactive component in the bundle.
   */
  staticReport?: boolean;
  /**
   * The language of the application to build, if only one.
   */
  locale?: string;
};

/**
 * Creates and returns the `build` command (alias `b`), building the project (see {@link buildLocales}), then, in a
 * workspace (a library in the `libs` of its `xaendar.json`), its libraries (see {@link buildLibraries}).
 *
 * @returns The configured `build` {@link Command} instance ready to be added to the root program.
 */
export function buildCommand(): Command {
  return new Command('build')
    .alias('b')
    .description('Build the application, then the libraries of a workspace')
    .argument('[library]', 'In a workspace, build this library only, by the name of its package or of its folder, with the ones it depends on')
    .addOption(new Option('--app', 'In a workspace, build the application only').conflicts('libs'))
    .option('--libs', 'In a workspace, build the libraries only')
    .option('--static-report', 'Tell what keeps each interactive component in the bundle of the browser')
    .option('--locale <tag>', 'In a project with i18n, build the application in this language only, which xaendar.json lists (default: every language)')
    .action(async (library: string | undefined, options: BuildCommandOptions) => await build(library, options));
}

/**
 * Builds the project holding the working directory, from its folder (see `enterProject`): the application, once or, with an
 * `i18n` section in its `xaendar.json`, once for each language (see {@link buildLocales}), then the libraries of a
 * workspace. The first that fails ends the command.
 *
 * The build of the application leaves the packages of the libraries its folder holds, `dist/<folder>` by default (see
 * `createLibraryFoldersPlugin`): the two are built in any order, alone or together.
 *
 * Exits the process with code `1`, building nothing, outside of a project, when a library is named with `--app`, the
 * libraries are asked for outside of a workspace, a language without the application, or two builds would write into the
 * same folder.
 *
 * @param library - The library to build alone, if any.
 * @param options - The options of the command.
 * @returns A promise resolving once the build ends.
 */
async function build(library: string | undefined, { app: appOnly, libs: libsOnly, staticReport, locale }: BuildCommandOptions): Promise<void> {
  const directory = process.cwd();
  const app = library === undefined && !libsOnly;
  const project = app ? enterApplication('build') : enterProject();
  if (library !== undefined && appOnly) {
    console.error(`✖  xd build ${library} --app asks for a library and for the application alone: leave out one of them.`);
    process.exit(1);
  }

  const workspace = isWorkspace(project?.config);
  if (!app && !workspace) {
    console.error(`✖  No workspace holds ${directory}: xd build ${library ?? '--libs'} builds ${library === undefined ? 'the libraries' : 'a library'} of a workspace.`);
    process.exit(1);
  }

  if (!app && locale !== undefined) {
    console.error(`✖  --locale ${locale} builds the application in one of its languages: the libraries of a workspace are built in none.`);
    process.exit(1);
  }

  const libs = workspace && !appOnly;
  if (libs) {
    await assertOutDirsApart(project!, app);
  }

  const built = !app || await buildLocales(staticReport, locale);
  if (libs && built) {
    await runI18nBuild(() => buildLibraries(project!, library));
  }
}
