import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { convertCompilerOptionsFromJson, createCompilerHost, createProgram, createSourceFile, flattenDiagnosticMessageText, type CompilerOptions } from 'typescript';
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
  ['router.isActive(\'/users\');'],
  ['router.isActive(\'/users\', { exact: true });'],
  ['router.isActive(\'/nope\');', '/nope'],
  ['back(router);'],
  ['back(router, \'/users/1\');'],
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
});
