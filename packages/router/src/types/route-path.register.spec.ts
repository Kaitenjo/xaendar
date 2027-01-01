import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { convertCompilerOptionsFromJson, createCompilerHost, createLanguageService, createProgram, createSourceFile, flattenDiagnosticMessageText, getDefaultLibFilePath, ScriptSnapshot, sys, type CompilerOptions } from 'typescript';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '../../../..').replaceAll('\\', '/');

/**
 * The file of an application registering its routes, in the router's directory but in no program of the repository: a
 * `Register` merged there would check every target of the package and of its specs against this table.
 */
const FIXTURE = `${ROOT}/packages/router/src/types/registered-routes.fixture.ts`;

/**
 * The calls of the fixture, each with the target it is expected to refuse, `undefined` for none.
 */
const CALLS: ReadonlyArray<readonly [call: string, refused?: string]> = [
  ['await router.navigate(\'/\');'],
  ['await router.navigate(\'/users/42?tab=posts\');'],
  ['await router.navigate(`/users/${id}/edit`, { replace: true });'],
  ['await router.navigate(computed);'],
  ['await router.navigate(\'?page=2\');'],
  ['await router.navigate(\'/nope\');', '/nope'],
  ['router.href(\'/users/1\');'],
  ['router.href(\'/users/1/delete\');', '/users/1/delete'],
  ['await router.navigate(`/users/${encodeURIComponent(id)}`);'],
  ['router.href(`/users/${encodeURIComponent(id)}/edit`);'],
  ['router.isActive(\'/users\');'],
  ['router.isActive(\'/users\', { exact: true });'],
  ['router.isActive(\'/nope\');', '/nope'],
  ['back(router);'],
  ['back(router, \'/users/1\');'],
  ['back(router, undefined);'],
  ['back(router, computed);'],
  ['back(router, oneOfTwo);'],
  ['back(router, \'/nope\');', '/nope'],
  ['await prefetch(router, \'/users/1/edit\');'],
  ['await prefetch(router, new URL(\'https://example.com/nope\'));'],
  ['await prefetch(router, \'/nope\');', '/nope'],
  ['await harness.navigate(\'/users/1/edit\');'],
  ['await harness.navigate(\'/nope\');', '/nope']
];

/**
 * The source of the fixture: a table registered by declaration merging, as an application does, and the calls.
 */
const SOURCE = [
  'import { back, defineRoutes, prefetch, Router } from \'@xaendar/router\';',
  'import { startRouter } from \'@xaendar/router/testing\';',
  'const Page = class {} as unknown as CustomElementConstructor;',
  'export const routes = defineRoutes([',
  '  { path: \'\', component: Page },',
  '  { path: \'users/:id\', component: Page, children: [{ path: \'edit\', component: Page }] },',
  '  { path: \'**\', component: Page }',
  ']);',
  'declare module \'@xaendar/router\' {',
  '  interface Register {',
  '    readonly routes: typeof routes;',
  '  }',
  '}',
  'declare const router: Router;',
  'declare const id: string;',
  'declare const computed: string;',
  'declare const oneOfTwo: \'/\' | \'/users/1\';',
  'export async function check(): Promise<void> {',
  '  await using harness = await startRouter(routes);',
  ...CALLS.map(([call]) => `  ${call}`),
  '}',
  ''
].join('\n');

/**
 * The options of the repository's programs, the aliases of the packages made absolute.
 */
function compilerOptions(): CompilerOptions {
  const { compilerOptions: json } = JSON.parse(readFileSync(`${ROOT}/tsconfig.json`, 'utf-8')) as { compilerOptions: Record<string, unknown> & { paths: Record<string, string[]> } };
  const { options } = convertCompilerOptionsFromJson(json, ROOT);
  const paths = Object.fromEntries(Object.entries(json.paths).map(([alias, targets]) => [alias, targets.map(target => resolve(ROOT, target))]));
  return { ...options, paths, strict: true, skipLibCheck: true, noEmit: true };
}

/**
 * Asks TypeScript, as an editor does, what it proposes in the target of each function of the router.
 *
 * @param table - The elements of the table registered, `undefined` to register none.
 * @returns The paths proposed by function.
 */
function completions(table: string | undefined): Record<string, string[]> {
  const before = [
    'import { back, defineRoutes, prefetch, Router } from \'@xaendar/router\';',
    'import type { RouterHarness } from \'@xaendar/router/testing\';',
    'declare const component: CustomElementConstructor;',
    'declare const router: Router;',
    'declare const harness: RouterHarness;',
    ...table === undefined ? [] : [
      `export const routes = defineRoutes([${table}]);`,
      'declare module \'@xaendar/router\' { interface Register { readonly routes: typeof routes } }'
    ]
  ].join('\n');
  const calls = ['router.navigate(\'', 'router.href(\'', 'router.isActive(\'', 'prefetch(router, \'', 'back(router, \'', 'harness.navigate(\''];
  const source = `${before}\n${calls.map(call => `${call}');`).join('\n')}\n`;
  const service = createLanguageService({
    getScriptFileNames: () => [FIXTURE, `${ROOT}/packages/signals/src/globals.d.ts`],
    getScriptVersion: () => '1',
    getScriptSnapshot: fileName => {
      const text = fileName === FIXTURE ? source : sys.readFile(fileName);
      return text === undefined ? undefined : ScriptSnapshot.fromString(text);
    },
    getCurrentDirectory: () => ROOT,
    getCompilationSettings: compilerOptions,
    getDefaultLibFileName: getDefaultLibFilePath,
    fileExists: sys.fileExists,
    readFile: sys.readFile,
    directoryExists: sys.directoryExists,
    getDirectories: sys.getDirectories
  });
  return Object.fromEntries(calls.map(call => [
    call.slice(0, call.indexOf('(')),
    // the error of the target being written comes after the paths
    (service.getCompletionsAtPosition(FIXTURE, source.indexOf(`\n${call}');`) + 1 + call.length, {})?.entries ?? []).map(({ name }) => name).filter(name => name.startsWith('/')).sort()
  ]));
}

describe('the targets of the router, an application having registered its routes', () => {
  it('are checked by the signatures of navigate, href, isActive, back, prefetch and the navigate of the harness', () => {
    const options = compilerOptions();
    const host = createCompilerHost(options);
    const { getSourceFile, fileExists, readFile } = host;
    host.getSourceFile = (fileName, language, ...rest) => fileName === FIXTURE ? createSourceFile(fileName, SOURCE, language) : getSourceFile.call(host, fileName, language, ...rest);
    host.fileExists = fileName => fileName === FIXTURE || fileExists.call(host, fileName);
    host.readFile = fileName => fileName === FIXTURE ? SOURCE : readFile.call(host, fileName);
    const program = createProgram([FIXTURE, `${ROOT}/packages/signals/src/globals.d.ts`], options, host);
    const fixture = program.getSourceFile(FIXTURE)!;
    const diagnostics = [...program.getSyntacticDiagnostics(fixture), ...program.getSemanticDiagnostics(fixture)].map(diagnostic => {
      const { line } = fixture.getLineAndCharacterOfPosition(diagnostic.start!);
      return [SOURCE.split('\n')[line].trim(), flattenDiagnosticMessageText(diagnostic.messageText, '\n').split('\n')[0]];
    });

    expect(diagnostics).toEqual(CALLS.filter(([, refused]) => refused !== undefined).map(([call, refused]) => [
      call,
      expect.stringContaining(`not assignable to parameter of type '"No route matches \\"${refused}\\""`)
    ]));
  }, 120_000);

  it.each([
    [
      'the paths without parameters of the table, the nested ones from the root',
      '{ path: \'\', component }, { path: \'users\', component, children: [{ path: \'new\', component }, { path: \':id\', component }] }, { path: \'docs/**\', component }, { path: \'old\', redirectTo: \'/users\' }, { path: \'**\', component }',
      ['/', '/old', '/users', '/users/new']
    ],
    ['nothing in a table below a parameter', '{ path: \':lang\', component, children: [{ path: \'users\', component }] }', []],
    ['nothing when no table is registered', undefined, []]
  ])('are completed by the editor with %s', (_what, table, paths) => {
    expect(completions(table)).toEqual({ 'router.navigate': paths, 'router.href': paths, 'router.isActive': paths, 'prefetch': paths, 'back': paths, 'harness.navigate': paths });
  }, 120_000);
});
