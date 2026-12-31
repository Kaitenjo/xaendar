/*
  The table of routes `xd new --routing` writes, built with the plugins of `xd build` in a project depending on the router,
  whose compiler extension checks the table and the targets of the links.
*/
import { clearCompilerExtensionsCache } from '@xaendar/compiler';
import { disposeLanguageService } from '@xaendar/language-core';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { build, createLogger, type Logger } from 'vite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPlugins } from '../../../../utils/plugins';
import { appRoutesTs, HOME_PAGE, pageRoute, PAGES_FOLDER } from './app-routes-ts';

const TIMEOUT = 120_000;
const REPOSITORY = resolve(import.meta.dirname, '../../../../../../..').replaceAll('\\', '/');
const HOME = pageRoute('', HOME_PAGE, `./${PAGES_FOLDER}`);
const COMPONENT = `import { CustomElement, WebComponent } from '@xaendar/core';\n\n@WebComponent({ selector: '${HOME_PAGE}', templateUrl: './${HOME_PAGE}.xd.component.html' })\nexport class HomePageComponent extends CustomElement {}\n`;
const template = (to: string) => `@import { RouterLinkDirective } from '@xaendar/router-directives';\n<a @@routerLink(to="${to}")>x</a>\n`;

/**
 * The parts of the core the project uses, and the directive of the links, typed as the real one.
 */
const CORE = `
export type InputSignal<T> = () => T;
type Decorator = (...args: any[]) => any;
export declare function WebComponent(options: object): Decorator;
export declare function Directive(options: object): Decorator;
export declare const Property: (value: unknown) => Decorator;
export declare class CustomElement extends HTMLElement {}
export declare class CustomDirective {}
`;
const DIRECTIVES = `
import { CustomDirective, Directive, Property, type InputSignal } from '@xaendar/core';
import type { RouteTarget } from '@xaendar/router';
@Directive({ selector: 'routerLink' })
export class RouterLinkDirective<const To extends string = string> extends CustomDirective {
  @Property(null) public accessor to!: InputSignal<RouteTarget<To> | null>;
}
`;

let root: string;
let warnings: string[];
let errors: string[];

/**
 * Writes some files of the project.
 */
function write(files: Record<string, string>): void {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(`${root}/${path}`), { recursive: true });
    writeFileSync(`${root}/${path}`, content);
  }
}

/**
 * Builds the project as `xd build` does, without writing it.
 */
async function buildProject(): Promise<string> {
  const customLogger: Logger = Object.assign(createLogger('silent'), { warn: (message: string) => { warnings.push(message); }, error: (message: string) => { errors.push(message); } });
  const output = await build({
    root,
    configFile: false,
    customLogger,
    plugins: createPlugins(),
    build: { write: false, minify: false, lib: { entry: `${root}/src/app.routes.ts`, formats: ['es'] }, rolldownOptions: { external: [/^@xaendar\//], checks: { pluginTimings: false } } }
  });
  return JSON.stringify(output);
}

beforeAll(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-new-routes-'))).replaceAll('\\', '/');
  write({
    'package.json': JSON.stringify({ name: 'app', type: 'module', dependencies: { '@xaendar/router': '1' } }),
    'tsconfig.json': JSON.stringify({
      compilerOptions: {
        strict: true, noEmit: true, target: 'esnext', module: 'esnext', moduleResolution: 'bundler', types: [], skipLibCheck: true,
        paths: {
          '@xaendar/core': ['./stubs/core.ts'],
          '@xaendar/router-directives': ['./stubs/router-directives.ts'],
          '@xaendar/router': [`${REPOSITORY}/packages/router/src/public-api.ts`],
          '@xaendar/di': [`${REPOSITORY}/packages/di/src/public-api.ts`],
          '@xaendar/internals/dom': [`${REPOSITORY}/packages/internals/src/dom/index.ts`],
          '@xaendar/types': [`${REPOSITORY}/packages/types/src/public-api.ts`]
        }
      },
      include: ['src'],
      files: [`${REPOSITORY}/packages/signals/src/globals.d.ts`]
    }),
    'stubs/core.ts': CORE,
    'stubs/router-directives.ts': DIRECTIVES,
    'node_modules/@xaendar/router/package.json': JSON.stringify({ name: '@xaendar/router', xaendar: { compilerExtension: './compiler.js' } }),
    // The extension itself, from the sources of the repository: Vitest reads the module, a script for Node, which follows its aliases
    'node_modules/@xaendar/router/compiler.js': 'export { default } from \'@xaendar/router/compiler\';\n',
    [`src/${PAGES_FOLDER}/${HOME_PAGE}/${HOME_PAGE}.xd.component.ts`]: COMPONENT
  });
  // The plugin of the decorators, which the project depends on
  symlinkSync(`${REPOSITORY}/node_modules/@babel`, `${root}/node_modules/@babel`, 'junction');
});

beforeEach(() => {
  warnings = [];
  errors = [];
  vi.spyOn(process, 'cwd').mockReturnValue(root);
  vi.spyOn(console, 'error').mockImplementation((message: string) => { errors.push(message); });
  write({ 'src/app.routes.ts': appRoutesTs(), [`src/${PAGES_FOLDER}/${HOME_PAGE}/${HOME_PAGE}.xd.component.html`]: template('/') });
});

afterEach(() => {
  clearCompilerExtensionsCache();
  // The type-check of a build keeps the files it read for the whole process: the next build is another one
  disposeLanguageService();
  vi.restoreAllMocks();
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('the build of the routes of a new project', () => {
  it('warns about nothing, and holds nothing of the extension', async () => {
    const code = await buildProject();

    expect([...warnings, ...errors]).toEqual([]);
    expect(code).toContain('defineRoutes');
    expect(code).not.toContain('No route matches');
  }, TIMEOUT);

  it('warns once about a route the table has twice, with the file and the line', async () => {
    write({ 'src/app.routes.ts': appRoutesTs([HOME, HOME]) });
    await buildProject();

    expect(errors).toEqual([]);
    expect(warnings.filter(message => message.includes('app.routes.ts'))).toHaveLength(1);
    expect(warnings).toEqual([expect.stringContaining(`${root}/src/app.routes.ts\n[Ln 5, Col 11] - "/": the same path as a route before it, which always matches first\n ---> ''`)]);
  }, TIMEOUT);

  it('fails with one sentence on a link leading to no route', async () => {
    write({ 'src/app.routes.ts': appRoutesTs([HOME, pageRoute('users/:id', HOME_PAGE, `./${PAGES_FOLDER}`)]), [`src/${PAGES_FOLDER}/${HOME_PAGE}/${HOME_PAGE}.xd.component.html`]: template('/usres/42') });

    await expect(buildProject()).rejects.toThrow();
    expect(errors.join('\n').match(/No route matches/g)).toHaveLength(1);
    expect(errors.join('\n')).toContain('[Ln 2, Col 21] - No route matches "/usres/42". Did you mean "/users/:id"?\n ---> /usres/42');
  }, TIMEOUT);
});
