import { Command } from 'commander';
import { buildLibraries } from '../../utils/build-libraries/build-libraries.utils';
import { buildLocales } from '../../utils/build-project/build-project.utils';
import { runI18nBuild } from '../../utils/i18n-build/i18n-build.utils';
import { enterProject, isWorkspace } from '../../utils/xaendar-config/xaendar-config.utils';

/**
 * Creates and returns the `build` command (alias `b`), building the project (see {@link buildLocales}), or, in a
 * workspace (a library in the `libs` of its `xaendar.json`), its libraries (see {@link buildLibraries}).
 *
 * @returns The configured `build` {@link Command} instance ready to be added to the root program.
 */
export function buildCommand(): Command {
  return new Command('build')
    .alias('b')
    .description('Build the project, or the libraries of a workspace')
    .argument('[library]', 'In a workspace, the library to build, by the name of its package or of its folder (default: every library)')
    .option('--static-report', 'Tell what keeps each interactive component in the bundle of the browser')
    .option('--locale <tag>', 'In a project with i18n, build this language only, which xaendar.json lists (default: every language)')
    .action(async (library: string | undefined, options: { staticReport?: boolean, locale?: string }) => await build(library, options.staticReport, options.locale));
}

/**
 * Builds the libraries of the workspace holding the working directory, or else the project holding it, from the folder
 * of the project (see `enterProject`): once, or, with an `i18n` section in its `xaendar.json`, once for each language
 * (see {@link buildLocales}).
 *
 * Exits the process with code `1` when a library is named outside of a workspace, or a language asked for in a workspace.
 *
 * @param library - The library to build, if any.
 * @param staticReport - Whether the build of a project tells what keeps each interactive component in the bundle.
 * @param locale - The language of the project to build, if only one.
 * @returns A promise resolving once the build ends.
 */
async function build(library: string | undefined, staticReport: boolean | undefined, locale: string | undefined): Promise<void> {
  const directory = process.cwd();
  const project = enterProject();
  if (isWorkspace(project?.config)) {
    if (locale !== undefined) {
      console.error(`✖  --locale ${locale} builds a project in one of its languages: the libraries of a workspace are built in none.`);
      process.exit(1);
    }

    await runI18nBuild(() => buildLibraries(project!, library));
  } else if (library === undefined) {
    await buildLocales(staticReport, locale);
  } else {
    console.error(`✖  No workspace holds ${directory}: xd build ${library} builds a library of a workspace.`);
    process.exit(1);
  }
}
