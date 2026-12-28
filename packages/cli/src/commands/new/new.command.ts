import { isValidCustomElementName } from '@xaendar/internals';
import { Command, InvalidArgumentError } from 'commander';
import { execSync } from 'node:child_process';
import { resolve } from 'node:path';
import type { I18nMode } from '../../types/i18n-mode.type';
import { checkProjectDirectory, createFiles, createProjectDirectory, resolveStyle } from '../../utils/scaffold/scaffold.utils';
import { STYLES } from '../../utils/style/style';
import { CLIENT_RENDERING, ROUTED_CLIENT_RENDERING, ROUTED_SERVER_RENDERING, SERVER_RENDERING } from './rendering/rendering';
import { buildStructure } from './structure/structure';

/**
 * Reads the mode given to `--i18n`.
 *
 * @param value - The value of the option.
 * @returns The mode.
 * @throws {InvalidArgumentError} When the value is no mode, such as the name of the project written after the option.
 */
function toI18nMode(value: string): I18nMode {
  if (value !== 'build' && value !== 'runtime') {
    throw new InvalidArgumentError('Give build (a build for each language) or runtime (one build holding every language), or write the name of the project before the option: xd new my-app --i18n.');
  }

  return value;
}

/**
 * Creates and returns the `new` command.
 *
 * Scaffolds a new Xaendar project by generating the base directory structure
 * and initial component files, in the folder named after it in `--path`, whose
 * missing folders it creates. The stylesheet format is asked on the terminal
 * when `--style` is not given, once the folder is known to be usable, which is
 * checked again once it is answered (see `createProjectDirectory`). With
 * `--ssr`, the project renders its pages on the server, with a server of its
 * own and the entry rendering a page; with `--routing`, it gets the router,
 * its table of routes and a home page; with `--i18n`, it is built in each of
 * its languages (English and Italian), with `@xaendar/i18n`, their catalogs and
 * a template using messages, and, with `--ssr`, a server serving each language
 * under its prefix; with `--i18n runtime`, one build holds them all, and the
 * root component changes the one shown in the page.
 *
 * @returns The configured `new` {@link Command} instance ready to be
 *   added to the root program.
 */
export function newCommand(): Command {
  return new Command('new')
    .description('Scaffold a new Xaendar project')
    .argument('<name>', 'Name of the project to create')
    .option('-p, --path <path>', 'Custom path for the generated project (default: current directory)')
    .option('-s, --style <style>', `Stylesheet format of the components (${STYLES.join(', ')})`)
    .option('--ssr', 'Render the pages on the server, with Declarative Shadow DOM')
    .option('--routing', 'Add the router: the table of the routes, a home page and the outlet showing it')
    .option('--i18n [mode]', 'Translate the project: its languages in xaendar.json, their catalogs, @xaendar/i18n and a template with messages. Mode: build, a build for each language (default), or runtime, one build whose user changes the language in the page', toI18nMode)
    .action(async (name: string, options: { path?: string, style?: string, ssr?: boolean, routing?: boolean, i18n?: I18nMode | true }) => {
      const workingDirectory = options.path || process.cwd();
      const projectDirectory = resolve(workingDirectory, name);

      // The root component is named after the project: its name is checked before anything is written
      if (!isValidCustomElementName(`${name}-root`)) {
        process.exit(1);
      }

      checkProjectDirectory(projectDirectory);
      const style = await resolveStyle(options.style);
      createProjectDirectory(projectDirectory);
      const rendering = options.routing
        ? options.ssr ? ROUTED_SERVER_RENDERING : ROUTED_CLIENT_RENDERING
        : options.ssr ? SERVER_RENDERING : CLIENT_RENDERING;
      createFiles(buildStructure({ name, style, rendering, i18n: options.i18n === true ? 'build' : options.i18n }), projectDirectory, style);
      execSync('npm i', { stdio: 'inherit', cwd: projectDirectory });
    });
}
