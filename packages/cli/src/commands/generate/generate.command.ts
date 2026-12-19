import { Command } from 'commander';
import { dirname, resolve } from 'node:path';
import type { ResolvedLibrary } from '../../types/resolved-library.type';
import { addLibraryExport, findProjectLibrary } from '../../utils/library/library.utils';
import { STYLES } from '../../utils/style/style';
import { readProject } from '../../utils/xaendar-config/xaendar-config.utils';
import { generateComponent } from './component/component.command';
import { generateGuard } from './guard/guard.command';
import { generateLibrary } from './library/library.command';
import { generatePage, type GeneratePageOptions } from './page/page.command';

/**
 * Creates and returns the `generate` command (alias `g`) with all its
 * sub-commands registered.
 *
 * @returns The configured `generate` {@link Command} instance ready to be
 *   added to the root program.
 */
export function generateCommand(): Command {
  return new Command('generate')
    .alias('g')
    .description('Generate Xaendar building blocks')
    .addCommand(
      new Command('component')
        .alias('c')
        .argument('<name>', 'Name of the component, used as its selector')
        .option('-p, --path <path>', 'Custom path for the generated component (default: current directory, or the sources of the library)')
        .option('-f, --force', 'Force generation deleting current component if already exists')
        .option('-l, --library <library>', 'Library of the workspace the component belongs to, by the name of its package or of its folder: its entry exports it (default: the library holding the path)')
        .description('Generate a new component (creates <name>/ folder with .ts, .html, .spec.ts and the stylesheet in the format set in xaendar.json)')
        .action((name: string, options: { path?: string, force?: boolean, library?: string }) => generateWorkspaceComponent(name, options))
    )
    .addCommand(
      new Command('page')
        .alias('p')
        .argument('<name>', 'Name of the component of the page, used as its selector (users-page)')
        .option('-p, --path <path>', 'Custom path for the generated page (default: the pages folder beside the table of the routes, else the current directory)')
        .option('-f, --force', 'Force generation deleting current page if already exists')
        .option('-r, --route <route>', 'Path of the route (default: the name without its -page ending)')
        .option('--routes <file>', 'File of the table the route is added to (default: src/app.routes.ts of the project)')
        .description('Generate a page: a component, and its route in the table of the routes, loading it when first shown')
        .action((name: string, options: GeneratePageOptions) => generatePage(name, options))
    )
    .addCommand(
      new Command('guard')
        .alias('gd')
        .argument('<name>', 'Name of the guard (auth, has-role)')
        .option('-p, --path <path>', 'Custom path for the generated guard (default: current directory)')
        .option('-f, --force', 'Force generation replacing current guard if already exists')
        .description('Generate a guard of the router (creates <name>.guard.ts and its spec)')
        .action((name: string, options: { path?: string, force?: boolean }) => generateGuard(name, options.path ? resolve(options.path) : process.cwd(), !!options.force))
    )
    .addCommand(
      new Command('library')
        .alias('l')
        .argument('<name>', 'Name of the package of the library (@acme/ui), its folder being the name without the scope')
        .option('-p, --path <path>', 'Custom path for the generated workspace (default: current directory)')
        .option('-s, --style <style>', `Stylesheet format of the components (${STYLES.join(', ')})`)
        .option('--ssr', 'Render the pages of the project on the server, and compile the library for the server too')
        .description('Create a workspace developing a library: the project testing it, and the library in libraries/<folder>')
        .action(async (name: string, options: { path?: string, style?: string, ssr?: boolean }) => await generateLibrary(name, options))
    );
}

/**
 * Generates a component, in a library of the workspace when one is named or holds the path: in the sources of the
 * library by default, and exported by its entry. The workspace is the one holding the path, the working directory when
 * none is given, as the project whose style the component takes.
 *
 * @param name - The name of the component.
 * @param options - The path of the component, whether to replace an existing one, and the library it belongs to.
 */
function generateWorkspaceComponent(name: string, options: { path?: string, force?: boolean, library?: string }): void {
  const cwd = process.cwd();
  let path = options.path ? resolve(options.path) : cwd;
  const project = readProject(path);
  let library: ResolvedLibrary | undefined;
  if (options.library === undefined) {
    library = project && findProjectLibrary(project, path);
  } else {
    if (!project) {
      console.error(`✖  No workspace holds ${path}: create one with xd generate library ${options.library}.`);
      process.exit(1);
    }

    library = findProjectLibrary(project, path, options.library)!;
    // Outside of the folder of the library, the component goes beside its entry
    if (!options.path && findProjectLibrary(project, cwd)?.name !== library.name) {
      path = dirname(library.entry);
    }
  }

  generateComponent(name, path, !!options.force);
  if (library) {
    addLibraryExport(library.entry, resolve(path, name, `${name}.xd.component.ts`));
  }
}
