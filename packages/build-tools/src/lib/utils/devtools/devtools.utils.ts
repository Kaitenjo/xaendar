import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { createSourceFile, type Expression, isAsExpression, isCallExpression, isIdentifier, isNonNullExpression, isParenthesizedExpression, isSatisfiesExpression, isTypeAssertionExpression, isVariableStatement, NodeFlags, ScriptKind, ScriptTarget } from 'typescript';
import type { Connect, ViteDevServer } from 'vite';
import { DEVTOOLS_PACKAGE, DEVTOOLS_PANEL_PATH } from '../../costants/devtools-module';

/**
 * The entries the runtime gives the devtools, by the package holding each: the ones of `@xaendar/di` only in a project
 * using it.
 */
const RUNTIME_ENTRIES = { '@xaendar/core': '@xaendar/core/devtools', '@xaendar/di': '@xaendar/di/devtools' } as const;

/**
 * A declaration at the start of a line that may hold a signal: the cheap look at a module before it is parsed.
 */
const CONSTANT_RE = /^(?:export )?const [\w$]+\b[^\n]*=/m;

/**
 * A module whose signals are named: a script of the project.
 */
const SCRIPT_RE = /^[^\0?]+\.[cm]?[jt]s$/;

/**
 * The types of the files of the panel, by their extension.
 */
const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml'
};

/**
 * Finds the entries of the runtime the packages installed in the project provide, for the dependencies Vite optimizes:
 * found at the first page otherwise, they would be optimized again and the page loaded twice, the devtools and the
 * application sharing the state of `@xaendar/core` only once both come from the same run.
 *
 * @param dir - The folder of the project.
 * @param exclude - The packages Vite does not optimize.
 * @returns The entries, none of a package reached through an alias, which Vite does not optimize.
 */
export function findRuntimeEntries(dir: string, exclude: readonly string[]): string[] {
  return Object.entries(RUNTIME_ENTRIES).filter(([name]) => !exclude.includes(name) && isInstalled(dir, name)).map(([, entry]) => entry);
}

/**
 * Tells whether a package is installed for a folder.
 *
 * @param dir - The folder.
 * @param name - The name of the package.
 * @returns `true` when the `node_modules` of the folder, or the one of a folder holding it, has the package.
 */
function isInstalled(dir: string, name: string): boolean {
  return existsSync(resolve(dir, 'node_modules', name)) || (dirname(dir) !== dir && isInstalled(dirname(dir), name));
}

/**
 * Generates the module starting the devtools, which loads the runtime of the application once a panel connects.
 *
 * @param base - The base of the dev server.
 * @param hasDi - Whether the project uses `@xaendar/di`.
 * @returns The code.
 */
export function generateDevtoolsModule(base: string, hasDi: boolean): string {
  const entries = Object.values(RUNTIME_ENTRIES).slice(0, hasDi ? 2 : 1).map(entry => `import('${entry}')`).join(', ');
  return `import { startDevtools } from '${DEVTOOLS_PACKAGE}';

startDevtools(() => Promise.all([${entries}]), { panel: ${JSON.stringify(base.replace(/\/$/, '') + DEVTOOLS_PANEL_PATH)} });
`;
}

/**
 * Tells the devtools the names of the signals a module declares, which a signal does not know: a call added at the end of
 * the module, so that neither its lines nor its source map change.
 *
 * @param id - The id of the module.
 * @param code - Its code.
 * @returns The code to add, empty for a module of a package and for one declaring none.
 */
export function generateSignalNames(id: string, code: string): string {
  if (!SCRIPT_RE.test(id) || id.includes('/node_modules/') || !CONSTANT_RE.test(code)) {
    return '';
  }

  const names = createSourceFile(id, code, ScriptTarget.Latest, false, ScriptKind.TS).statements
    .filter(isVariableStatement)
    .filter(({ declarationList }) => declarationList.flags & NodeFlags.Const)
    .flatMap(({ declarationList }) => declarationList.declarations)
    .flatMap(({ name, initializer }) => isIdentifier(name) && initializer && isCall(initializer) ? [name.text] : []);
  const module = id.slice(id.lastIndexOf('/') + 1).replace(/\.\w+$/, '');
  return names.length ? `\n;globalThis.__XAENDAR_DEVTOOLS__?.names(${JSON.stringify(module)}, { ${names.join(', ')} });` : '';
}

/**
 * Tells whether an expression is a call, for the runtime: the parentheses and what only TypeScript reads (`as`, `satisfies`,
 * `!`, `<T>`) change nothing there.
 *
 * @param expression - The expression.
 * @returns `true` when it is.
 */
function isCall(expression: Expression): boolean {
  while (isParenthesizedExpression(expression) || isAsExpression(expression) || isSatisfiesExpression(expression) || isNonNullExpression(expression) || isTypeAssertionExpression(expression)) {
    expression = expression.expression;
  }

  return isCallExpression(expression);
}

/**
 * Creates the middleware serving the panel, built in the package of the devtools.
 *
 * @param server - The dev server.
 * @returns The middleware.
 */
export function createPanelMiddleware(server: ViteDevServer): Connect.NextHandleFunction {
  let folder: Promise<string | undefined> | undefined;
  return function servePanel(request, response, next) {
    const path = decodePath(request.url!);
    // Behind a base the middlewares of Vite see the path without it, once theirs ran: this one runs before
    const base = server.config.base.replace(/\/$/, '');
    const prefix = [base + DEVTOOLS_PANEL_PATH, DEVTOOLS_PANEL_PATH].find(prefix => path?.startsWith(prefix));
    if (!path || !prefix) {
      next();
      return;
    }

    folder ??= findPanel(server);
    void folder.then(async dir => {
      for (const [name, value] of Object.entries(server.config.server.headers ?? {})) {
        response.setHeader(name, value!);
      }

      // A path out of the folder is none of the panel
      const file = dir && resolve(dir, path.slice(prefix.length) || 'index.html');
      const content = file && file.startsWith(dir + sep) ? await readFile(file).catch(() => undefined) : undefined;
      response.statusCode = content ? 200 : 404;
      response.setHeader('Content-Type', content ? CONTENT_TYPES[extname(file!)] ?? 'application/octet-stream' : 'text/plain; charset=utf-8');
      response.end(content ?? (dir ? 'Not found' : `The panel of ${DEVTOOLS_PACKAGE} is not built: in the repository of Xaendar run npm run build:devtools`));
    });
  };
}

/**
 * Reads the path of a request.
 *
 * @param url - The URL of the request.
 * @returns The path decoded, `undefined` when it is malformed.
 */
function decodePath(url: string): string | undefined {
  try {
    return decodeURIComponent(url.split('?')[0]);
  } catch {
    return undefined;
  }
}

/**
 * Finds the folder of the panel: the one the published package holds, or, in the repository of Xaendar, whose packages
 * are read from their sources, the one its build writes.
 *
 * @param server - The dev server.
 * @returns The folder, `undefined` when the panel is not built.
 */
async function findPanel(server: ViteDevServer): Promise<string | undefined> {
  const agent = await server.environments.client.pluginContainer.resolveId(DEVTOOLS_PACKAGE, import.meta.filename);
  // `dist/xaendar-devtools.js` of the package, or `src/public-api.ts` of its sources
  const root = agent && resolve(dirname(agent.id), '..');
  return root ? [resolve(root, 'panel'), resolve(root, '../../dist', DEVTOOLS_PACKAGE, 'panel')].find(dir => existsSync(resolve(dir, 'index.html'))) : undefined;
}
