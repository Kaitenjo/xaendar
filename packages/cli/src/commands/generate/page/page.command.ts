import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { readProject } from '../../../utils/xaendar-config/xaendar-config.utils';
import { appRoutesTs, pageRoute, PAGES_FOLDER } from '../../new/templates/app-routes-ts/app-routes-ts';
import { generateComponent } from '../component/component.command';

/**
 * The table of the routes of a project, relative to its folder: the one `xd new --routing` writes.
 */
const ROUTES_FILE = join('src', 'app.routes.ts');

/**
 * Where a table of routes begins: the array `defineRoutes` receives.
 */
const TABLE_START = /defineRoutes\(\s*\[/g;

/**
 * Where the table a project exports as `routes` begins, among the several a file may hold.
 */
const EXPORTED_TABLE_START = /export\s+const\s+routes\b[^=]*=\s*defineRoutes\(\s*\[/;

/**
 * Finds where the routes of the table of a file begin: after the `[` of the table exported as `routes`, else of the
 * only `defineRoutes([` of the file. Text only: a file holding several tables and none exported as `routes`, or the
 * words in a comment before the table, is not edited.
 *
 * @param content - The source of the file.
 * @returns The index of the first route, `-1` when the file holds no table, or no table to choose.
 */
function findTableStart(content: string): number {
  const exported = EXPORTED_TABLE_START.exec(content);
  if (exported) {
    return exported.index + exported[0].length;
  }

  const tables = Array.from(content.matchAll(TABLE_START));
  return tables.length === 1 ? tables[0].index + tables[0][0].length : -1;
}

/**
 * The options of `xd generate page`.
 */
export type GeneratePageOptions = {
  /**
   * The folder the one of the page is created in: by default the folder `pages` beside the table of the routes, else
   * the working directory.
   */
  path?: string;
  /**
   * Whether to replace the page when its folder exists.
   */
  force?: boolean;
  /**
   * The path of the route (`users/:id`): by default the name of the page, without its `-page` ending.
   */
  route?: string;
  /**
   * The file of the table the route is added to: by default `src/app.routes.ts` of the project holding the page.
   */
  routes?: string;
};

/**
 * Generates a page: a component (see `generateComponent`), and its route, loading it when first shown, in the table of
 * the routes of the project.
 *
 * The route is written first in the table, where no route written before it hides it. A table that is missing is
 * created with it, and the command tells how to start the router; a table declaring the page already is left as it
 * is. The command prints the route to add, leaving the table as it is, when it cannot place it: a file without the
 * array `defineRoutes` receives (or with several, none exported as `routes`), and a route with a `:name` or `**`
 * segment, which written first would hide the routes after it.
 *
 * @param name - The name of the component of the page, used as its selector (`users-page`).
 * @param options - Where the page goes, the path of its route and the table it is added to.
 */
export function generatePage(name: string, options: GeneratePageOptions): void {
  const project = readProject(options.path ? resolve(options.path) : process.cwd());
  const table = options.routes ? resolve(options.routes) : project && join(project.dir, ROUTES_FILE);
  const path = options.path ? resolve(options.path) : table ? join(dirname(table), PAGES_FOLDER) : process.cwd();

  generateComponent(name, path, !!options.force, undefined, false);

  const routePath = (options.route ?? name.replace(/-page$/, '')).replace(/^\/+/, '');
  if (!table) {
    console.log(`   No project holds ${path}: add its route to the table of the routes yourself,`);
    console.log(`   ${pageRoute(routePath, name, './<folder of the page>')}`);
    return;
  }

  const folder = relative(dirname(table), path).split(sep).join('/');
  const route = pageRoute(routePath, name, /^\.\.?(?:\/|$)/.test(folder) ? folder : `./${folder}`.replace(/\/$/, ''));
  const shown = relative(process.cwd(), table);
  if (!existsSync(table)) {
    writeFileSync(table, appRoutesTs([route]), 'utf8');
    console.log(`✔  Route "${routePath}" declared in ${shown}, created with it. To start the router:`);
    console.log('   npm i @xaendar/router @xaendar/di');
    console.log('   bootstrap.ts: await provideRoot(provideRouter(routes)), then the root component, then defineRouterOutlet()');
    console.log('   the root template: <xd-router-outlet />, declared in the customElements of xaendar.json');
    return;
  }

  const content = readFileSync(table, 'utf8');
  const module = modulePath(route);
  if (['\'', '"', '`'].some(quote => content.includes(quote + module + quote))) {
    console.log(`✔  ${shown} declares the page already: left as it is`);
    return;
  }

  const index = findTableStart(content);
  if (index === -1) {
    console.log(`   ${shown} holds no defineRoutes([...]), or several: add the route to its table yourself,`);
    console.log(`   ${route}`);
    return;
  }

  if (routePath.split('/').some(segment => segment === '**' || segment.startsWith(':'))) {
    console.log(`   Written first, "${routePath}" would hide the routes after it: add it to ${shown} yourself, after the routes it must not take,`);
    console.log(`   ${route}`);
    return;
  }

  const rest = content.slice(index);
  // An empty table gets its only route, without a comma
  const added = rest.trimStart().startsWith(']') ? `\n  ${route}\n${rest.trimStart()}` : `\n  ${route},${rest}`;
  writeFileSync(table, content.slice(0, index) + added, 'utf8');
  console.log(`✔  Route "${routePath}" added to ${shown}`);
}

/**
 * Reads the module a generated route loads.
 *
 * @param route - The route, as `pageRoute` writes it.
 * @returns The specifier of its dynamic import.
 */
function modulePath(route: string): string {
  return route.slice(route.indexOf('import(\'') + 8, route.lastIndexOf('\')'));
}
