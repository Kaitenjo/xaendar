import babel from '@rolldown/plugin-babel';
import { clearCompilerExtensionsCache } from '@xaendar/compiler';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { build, createLogger, createServer, type InlineConfig, type Logger, type ViteDevServer } from 'vite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { toPosixPath } from '../../utils/path/path.utils';
import type { XaendarPluginOptions } from '../../types/xaendar-plugin-options.type';
import { xaendarPlugin } from './plugin';

const TIMEOUT = 120_000;
// The project, in a temporary folder, does not reach the packages of the repository
const DECORATORS = createRequire(import.meta.url).resolve('@babel/plugin-proposal-decorators');

/**
 * The extension of a package looking after its directive and the modules importing its routes: a path that is no route of the
 * project, read in the program, and a route declared with a trailing slash.
 */
const EXTENSION = `
export default {
  name: '@acme/links',
  apiVersion: 1,
  directives: [{
    module: '@acme/links',
    name: 'LinkDirective',
    check({ name, text }, { project, report }) {
      if (name !== 'to' || text === undefined) {
        return;
      }

      if (text === '/throw') {
        throw new Error('no idea');
      }

      const routes = project.program.getSourceFiles().find(({ fileName }) => fileName.endsWith('/src/routes.ts')).text;
      if (text === '/old') {
        report({ message: 'The page ' + text + ' is deprecated', severity: 'warning' });
      } else if (!routes.includes("'" + text + "'")) {
        report({ message: 'No route is ' + text, severity: 'error', replacesTypeErrors: true });
      }
    }
  }],
  checkModuleImports: ['@acme/links'],
  checkModule({ code }, { sourceFile, typescript, report }) {
    if (code.includes('throwing')) {
      throw new Error('no idea');
    }

    const visit = node => {
      if (typescript.isStringLiteral(node) && node.text.endsWith('/')) {
        report({ message: 'A route ends with no slash', severity: node.text === '/odd/' ? 'warning' : 'error', span: { start: node.getStart(), end: node.end } });
      }

      typescript.forEachChild(node, visit);
    };
    visit(sourceFile);
  }
};
`;

/**
 * Temporary directory holding the fixture project.
 */
let root: string;
let server: ViteDevServer | undefined;
const logged = { errors: new Array<string>(), warnings: new Array<string>() };

/**
 * Writes some files under the temporary directory, as JSON when they are not strings.
 *
 * @param files - The content of each file, by path relative to the temporary directory.
 */
function write(files: Record<string, unknown>): void {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(`${root}/${path}`), { recursive: true });
    writeFileSync(`${root}/${path}`, typeof content === 'string' ? content : JSON.stringify(content));
  }
}

const routes = (...paths: string[]) => `import { route } from '@acme/links';\nexport const routes: unknown[] = [\n${paths.map(path => `  route('${path}')`).join(',\n')}\n];\n`;
const template = (to: string) => `@import { LinkDirective } from '@acme/links';\n<a @@link(to="${to}")>x</a>\n`;

/**
 * The configuration of the fixture project, whose log is kept.
 *
 * @param moduleChecks - The checks of the modules shared with another build.
 * @returns The configuration.
 */
function config(moduleChecks?: XaendarPluginOptions['moduleChecks']): InlineConfig {
  const customLogger: Logger = Object.assign(createLogger('silent'), {
    error: (message: string) => { logged.errors.push(message); },
    warn: (message: string) => { logged.warnings.push(message); }
  });
  return {
    root,
    configFile: false,
    customLogger,
    // The decorators are transpiled first, as the CLI configures it
    plugins: [babel({ plugins: [[DECORATORS, { version: '2023-11' }]] }), xaendarPlugin({ compilerExtensions: ['@acme/links'], moduleChecks })],
    build: {
      write: false,
      minify: false,
      lib: { entry: `${root}/src/main.ts`, formats: ['es'] },
      // The warning on slow hooks says how loaded the machine is, nothing of the project
      rolldownOptions: { external: [/^@(xaendar|acme)\//], checks: { pluginTimings: false } }
    }
  };
}

beforeAll(() => {
  root = toPosixPath(realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-plugin-checks-'))));
  write({
    'package.json': { name: 'app', type: 'module', dependencies: { '@acme/links': '1' } },
    'tsconfig.json': { compilerOptions: { strict: true, noEmit: true, target: 'esnext', module: 'esnext', moduleResolution: 'bundler', types: [], skipLibCheck: true, paths: { '@xaendar/core': ['./stubs/core.ts'] } }, include: ['src'] },
    'stubs/core.ts': 'export type InputSignal<T> = () => T;\ntype Decorator = (...args: any[]) => any;\nexport declare function WebComponent(options: object): Decorator;\nexport declare function Directive(options: object): Decorator;\nexport declare const Property: { required: () => Decorator };\nexport declare class CustomElement extends HTMLElement {}\n',
    'node_modules/@acme/links/package.json': { name: '@acme/links', version: '1.0.0', type: 'module', exports: { '.': { types: './index.d.ts', default: './index.js' }, './package.json': './package.json' }, xaendar: { compilerExtension: './compiler.js', manifest: './manifest.json' } },
    'node_modules/@acme/links/compiler.js': EXTENSION,
    'node_modules/@acme/links/index.js': 'export const route = path => path;\nexport class LinkDirective {}\n',
    'node_modules/@acme/links/index.d.ts': 'import { InputSignal } from \'@xaendar/core\';\nexport declare function route(path: string): unknown;\nexport declare class LinkDirective { accessor to: InputSignal<\'/users\' | \'/old\' | \'/throw\'>; }\n',
    'node_modules/@acme/links/manifest.json': {
      schemaVersion: 2, name: '@acme/links', version: '1.0.0', xaendar: '1.2.0', ssr: false, selectors: [],
      exports: { '.': { LinkDirective: 'index#LinkDirective' } },
      declarations: { 'index#LinkDirective': { type: 'directive', className: 'LinkDirective', selector: 'link', module: '.', types: './index.d.ts', inputs: [{ name: 'to', type: '"/users" | "/old" | "/throw"', required: true }], events: [] } }
    },
    'src/main.ts': 'import \'./app.xd.component\';\nimport { routes } from \'./routes\';\nexport const count = routes.length;\n',
    'src/app.xd.component.ts': 'import { CustomElement, WebComponent } from \'@xaendar/core\';\n@WebComponent({ selector: \'my-app\', templateUrl: \'./app.xd.component.html\' })\nexport class App extends CustomElement {}\n'
  });
});

beforeEach(() => {
  logged.errors.length = 0;
  logged.warnings.length = 0;
  vi.spyOn(process, 'cwd').mockReturnValue(root);
  // Where the plugin logs in a build
  vi.spyOn(console, 'error').mockImplementation((message: string) => { logged.errors.push(message); });
  write({ 'src/app.xd.component.html': template('/users'), 'src/routes.ts': routes('/users') });
});

afterEach(async () => {
  await server?.close();
  server = undefined;
  clearCompilerExtensionsCache();
  vi.restoreAllMocks();
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('a build of a project depending on a package that looks after its directive', () => {
  it('compiles what the package finds right, with no option for its extension', async () => {
    await expect(build(config())).resolves.toBeDefined();

    expect(logged.errors).toEqual([]);
    expect(logged.warnings).toEqual([]);
  }, TIMEOUT);

  it('fails on an argument the package rejects, with its message in place of the type error', async () => {
    write({ 'src/app.xd.component.html': template('/nowhere') });

    await expect(build(config())).rejects.toThrow('Failed to compile component');
    expect(logged.errors.join('\n')).toContain('app.xd.component.html\n[Ln 2, Col 15] - No route is /nowhere\n ---> /nowhere');
    expect(logged.errors.join('\n')).not.toContain('satisfy');
  }, TIMEOUT);

  it('shows its warnings and goes on', async () => {
    write({ 'src/app.xd.component.html': template('/old'), 'src/routes.ts': routes('/users', '/odd/') });

    await expect(build(config())).resolves.toBeDefined();
    const warnings = logged.warnings.join('\n');
    expect(warnings).toContain('The page /old is deprecated');
    expect(warnings).toContain(`${root}/src/routes.ts\n[Ln 4, Col 9] - A route ends with no slash\n ---> '/odd/'`);
  }, TIMEOUT);

  it('shows once a warning of a module two builds share, and the ones of the modules of the second alone', async () => {
    write({ 'src/routes.ts': routes('/odd/'), 'src/server.ts': `import './main';\n${routes('/odd/')}` });
    const moduleChecks = new Map();
    const server = config(moduleChecks);

    await build(config(moduleChecks));
    await build({ ...server, build: { ...server.build, lib: false, ssr: `${root}/src/server.ts` } });
    const warnings = logged.warnings.filter(message => message.includes('A route ends with no slash'));
    expect(warnings).toEqual([expect.stringContaining('/src/routes.ts'), expect.stringContaining('/src/server.ts')]);

    await build(config(new Map()));
    expect(logged.warnings.filter(message => message.includes('/src/routes.ts'))).toHaveLength(2);
    rmSync(`${root}/src/server.ts`);
  }, TIMEOUT);

  it('fails naming the extension when its check of the arguments throws', async () => {
    write({ 'src/app.xd.component.html': template('/throw') });

    await expect(build(config())).rejects.toThrow('Failed to compile component');
    expect(logged.errors.join('\n')).toContain('The compiler extension "@acme/links" failed while checking the arguments of a directive: no idea');
  }, TIMEOUT);

  it('fails on a module the package rejects, with the file and the line', async () => {
    write({ 'src/routes.ts': routes('/users', '/a/', '/b/') });

    const error = await build(config()).catch((failure: unknown) => failure) as Error;
    expect(error.message).toContain(`${root}/src/routes.ts\n[Ln 4, Col 9] - A route ends with no slash\n ---> '/a/'\n[Ln 5, Col 9] - A route ends with no slash\n ---> '/b/'`);
  }, TIMEOUT);

  it('fails naming the extension when its check of a module throws', async () => {
    write({ 'src/routes.ts': `${routes('/users')}// throwing\n` });

    await expect(build(config())).rejects.toThrow('The compiler extension "@acme/links" failed while checking the module: no idea');
  }, TIMEOUT);
});

describe('the dev server of the same project', () => {
  const start = async () => server = await createServer({ ...config(), resolve: { alias: { '@xaendar/core': `${root}/stubs/core.ts` } }, server: { middlewareMode: true, ws: false, watch: null }, optimizeDeps: { noDiscovery: true }, ssr: { external: true } });

  it('does not serve a module the package rejects, giving the overlay the file and the line, and serves it once it is right', async () => {
    write({ 'src/routes.ts': routes('/users', '/a/') });
    const { environments: { client } } = await start();

    await expect(client.transformRequest('/src/routes.ts')).rejects.toMatchObject({ message: expect.stringContaining('A route ends with no slash'), plugin: 'xaendar:source', id: `${root}/src/routes.ts`, loc: { file: `${root}/src/routes.ts`, line: 4, column: 8 } });

    write({ 'src/routes.ts': routes('/users') });
    client.moduleGraph.invalidateAll();
    expect((await client.transformRequest('/src/routes.ts'))?.code).toContain('/users');
  }, TIMEOUT);

  it('shows a warning of a module once, whatever the environments transforming it', async () => {
    write({ 'src/routes.ts': routes('/odd/') });
    const { environments: { client, ssr } } = await start();

    await client.transformRequest('/src/routes.ts');
    await ssr.transformRequest('/src/routes.ts');
    expect(logged.warnings.filter(message => message.includes('A route ends with no slash'))).toHaveLength(1);
  }, TIMEOUT);

  it('logs what the package rejects in a template once it is checked, and serves the component', async () => {
    // The plugin type-checks nothing for the specs of Vitest, which it would take this server for
    vi.stubEnv('VITEST', '');
    write({ 'src/app.xd.component.html': template('/nowhere') });
    const { environments: { client } } = await start();

    expect(await client.transformRequest('/src/app.xd.component.ts')).toBeTruthy();
    await vi.waitFor(() => expect(logged.errors.join('\n')).toContain('No route is /nowhere'), { timeout: TIMEOUT / 2 });
  }, TIMEOUT);
});
