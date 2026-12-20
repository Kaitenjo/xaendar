import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appRoutesTs } from '../../new/templates/app-routes-ts/app-routes-ts';
import { generatePage } from './page.command';

let dir: string;
let log: string;

/**
 * Creates a project in the folder of the spec, with the table of the routes `xd new --routing` writes unless another
 * content, or none, is given.
 */
function createProject(routes: string | null = appRoutesTs()): string {
  const table = join(dir, 'src', 'app.routes.ts');
  mkdirSync(join(dir, 'src'));
  writeFileSync(join(dir, 'xaendar.json'), '{ "name": "app" }');
  if (routes !== null) {
    writeFileSync(table, routes);
  }

  return table;
}

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'xd-page-')));
  log = '';
  vi.spyOn(process, 'cwd').mockReturnValue(dir);
  vi.spyOn(console, 'log').mockImplementation((message = '') => {
    log += `${message}\n`;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

describe('generatePage()', () => {
  it('generates the page in the pages folder beside the table, and writes its route first in it', () => {
    const table = createProject();

    generatePage('users-page', {});

    expect(existsSync(join(dir, 'src', 'pages', 'users-page', 'users-page.xd.component.ts'))).toBe(true);
    expect(readFileSync(table, 'utf8')).toBe(`import { defineRoutes } from '@xaendar/router';

export const routes = defineRoutes([
  { path: 'users', load: async () => (await import('./pages/users-page/users-page.xd.component')).UsersPageComponent },
  { path: '', load: async () => (await import('./pages/home-page/home-page.xd.component')).HomePageComponent }
]);

declare module '@xaendar/router' {
  interface Register {
    readonly routes: typeof routes;
  }
}
`);
    expect(log).toContain(`✔  Route "users" added to ${join('src', 'app.routes.ts')}`);
  });

  it('takes the path of the route given, without its leading slashes, and a name without the -page ending as it is', () => {
    const table = createProject();

    generatePage('user-list', { route: '/admin/users' });
    generatePage('about-us', {});

    expect(readFileSync(table, 'utf8')).toContain('{ path: \'admin/users\', load: async () => (await import(\'./pages/user-list/user-list.xd.component\')).UserListComponent },');
    expect(readFileSync(table, 'utf8')).toContain('{ path: \'about-us\', load:');
  });

  it.each([['users/:id'], ['**'], ['docs/**']])('prints the route "%s", which written first would hide the routes after it', route => {
    const table = createProject();
    const content = readFileSync(table, 'utf8');

    generatePage('user-page', { route });

    expect(readFileSync(table, 'utf8')).toBe(content);
    expect(existsSync(join(dir, 'src', 'pages', 'user-page'))).toBe(true);
    expect(log).toContain(`Written first, "${route}" would hide the routes after it: add it to ${join('src', 'app.routes.ts')} yourself, after the routes it must not take,`);
    expect(log).toContain(`{ path: '${route}', load: async () => (await import('./pages/user-page/user-page.xd.component')).UserPageComponent }`);
  });

  it('writes the route in the table exported as routes, among several', () => {
    const table = createProject('const admin = defineRoutes([{ path: \'roles\' }]);\n\nexport const routes: readonly Route[] = defineRoutes([\n  { path: \'admin\', children: admin }\n]);\n');

    generatePage('users-page', {});

    expect(readFileSync(table, 'utf8')).toBe('const admin = defineRoutes([{ path: \'roles\' }]);\n\nexport const routes: readonly Route[] = defineRoutes([\n'
      + '  { path: \'users\', load: async () => (await import(\'./pages/users-page/users-page.xd.component\')).UsersPageComponent },\n  { path: \'admin\', children: admin }\n]);\n');
  });

  it('prints the route when the file holds several tables and none exported as routes', () => {
    const content = 'const admin = defineRoutes([]);\nexport const table = defineRoutes([]);\n';
    const table = createProject(content);

    generatePage('users-page', {});

    expect(readFileSync(table, 'utf8')).toBe(content);
    expect(log).toContain('holds no defineRoutes([...]), or several: add the route to its table yourself,');
  });

  it('finds the page a table declares with other quotes', () => {
    const content = 'export const routes = defineRoutes([{ path: "users", load: () => import("./pages/users-page/users-page.xd.component") }]);';
    const table = createProject(content);

    generatePage('users-page', {});

    expect(readFileSync(table, 'utf8')).toBe(content);
    expect(log).toContain('declares the page already: left as it is');
  });

  it('imports a page of a folder whose name starts with a dot as a relative module', () => {
    const table = createProject();

    generatePage('draft-page', { path: join(dir, 'src', '.drafts') });

    expect(readFileSync(table, 'utf8')).toContain('import(\'./.drafts/draft-page/draft-page.xd.component\')');
  });

  it('writes the only route of an empty table without a comma', () => {
    const table = createProject('export const routes = defineRoutes([\n]);\n');

    generatePage('users-page', {});

    expect(readFileSync(table, 'utf8'))
      .toBe('export const routes = defineRoutes([\n  { path: \'users\', load: async () => (await import(\'./pages/users-page/users-page.xd.component\')).UsersPageComponent }\n]);\n');
  });

  it('imports a page of another folder from the table, also above it or beside it', () => {
    const table = createProject();
    mkdirSync(join(dir, 'features'));

    generatePage('cart-page', { path: join(dir, 'src', 'shop') });
    generatePage('admin-page', { path: join(dir, 'features') });
    generatePage('top-page', { path: join(dir, 'src') });

    expect(readFileSync(table, 'utf8')).toContain('import(\'./shop/cart-page/cart-page.xd.component\')');
    expect(readFileSync(table, 'utf8')).toContain('import(\'../features/admin-page/admin-page.xd.component\')');
    expect(readFileSync(table, 'utf8')).toContain('import(\'./top-page/top-page.xd.component\')');
  });

  it('adds the route to the table given, its pages beside it', () => {
    createProject();
    mkdirSync(join(dir, 'src', 'admin'));
    writeFileSync(join(dir, 'src', 'admin', 'admin.routes.ts'), 'export const adminRoutes = defineRoutes([{ path: \'\' }]);');

    generatePage('roles-page', { routes: join(dir, 'src', 'admin', 'admin.routes.ts') });

    expect(existsSync(join(dir, 'src', 'admin', 'pages', 'roles-page'))).toBe(true);
    expect(readFileSync(join(dir, 'src', 'admin', 'admin.routes.ts'), 'utf8'))
      .toBe('export const adminRoutes = defineRoutes([\n  { path: \'roles\', load: async () => (await import(\'./pages/roles-page/roles-page.xd.component\')).RolesPageComponent },{ path: \'\' }]);');
  });

  it('creates a missing table with the route, and tells how to start the router', () => {
    const table = createProject(null);

    generatePage('users-page', {});

    expect(readFileSync(table, 'utf8')).toBe(appRoutesTs(['{ path: \'users\', load: async () => (await import(\'./pages/users-page/users-page.xd.component\')).UsersPageComponent }']));
    expect(log).toContain('npm i @xaendar/router @xaendar/di');
    expect(log).toContain('defineRouterOutlet()');
  });

  it('leaves a table declaring the page already as it is, when the page is generated again', () => {
    const table = createProject();

    generatePage('users-page', {});
    const content = readFileSync(table, 'utf8');
    generatePage('users-page', { force: true });

    expect(readFileSync(table, 'utf8')).toBe(content);
    expect(log).toContain('declares the page already: left as it is');
  });

  it('prints the route to add when the table is no array given to defineRoutes', () => {
    const content = 'export const routes: Route[] = [];\n';
    const table = createProject(content);

    generatePage('users-page', {});

    expect(readFileSync(table, 'utf8')).toBe(content);
    expect(log).toContain('holds no defineRoutes([...]), or several: add the route to its table yourself,');
    expect(log).toContain('{ path: \'users\', load: async () => (await import(\'./pages/users-page/users-page.xd.component\')).UsersPageComponent }');
  });

  it('generates the page in the working directory and prints its route when no project holds it', () => {
    generatePage('users-page', {});

    expect(existsSync(join(dir, 'users-page', 'users-page.xd.component.ts'))).toBe(true);
    expect(log).toContain(`No project holds ${dir}: add its route to the table of the routes yourself,`);
    expect(log).toContain('import(\'./<folder of the page>/users-page/users-page.xd.component\')');
  });
});
