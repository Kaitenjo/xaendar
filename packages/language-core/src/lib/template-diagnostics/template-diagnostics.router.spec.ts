import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DiagnosticCategory } from 'typescript';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { analyzeTemplate } from '../template-analysis/template-analysis';
import { toPosixPath } from '../utils/path/path.utils';
import { getTemplateDiagnostics } from './template-diagnostics';

const TIMEOUT = 120_000;
const REPOSITORY = toPosixPath(resolve(import.meta.dirname, '../../../../..'));

/**
 * The files of a project of an application registering its routes, whose `@xaendar/*` aliases lead to the sources of
 * the repository: the template is checked against the real `RouterLinkDirective` and `PrefetchDirective`.
 */
const FILES: Readonly<Record<string, string>> = {
  'src/routes.ts': [
    'import { defineRoutes } from \'@xaendar/router\';',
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
    ''
  ].join('\n'),
  'src/app.ts': [
    'import { CustomElement, WebComponent } from \'@xaendar/core\';',
    '@WebComponent({ selector: \'my-app\', templateUrl: \'./app.html\' })',
    'export class App extends CustomElement {',
    '  id = String(1);',
    '}',
    ''
  ].join('\n'),
  'src/app.html': ''
};

let root: string;

beforeAll(() => {
  root = toPosixPath(realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-language-core-router-'))));
  const { compilerOptions } = JSON.parse(readFileSync(`${REPOSITORY}/tsconfig.json`, 'utf-8')) as { compilerOptions: Record<string, unknown> & { paths: Record<string, string[]> } };
  const paths = Object.fromEntries(Object.entries(compilerOptions.paths).map(([alias, targets]) => [alias, targets.map(target => `${REPOSITORY}/${target.replace(/^\.\//, '')}`)]));
  const files: Record<string, string> = {
    ...FILES,
    'tsconfig.json': JSON.stringify({
      compilerOptions: { ...compilerOptions, rootDir: undefined, strict: true, skipLibCheck: true, paths },
      include: ['src'],
      files: [`${REPOSITORY}/packages/signals/src/globals.d.ts`]
    })
  };
  for (const [relativePath, text] of Object.entries(files)) {
    mkdirSync(dirname(`${root}/${relativePath}`), { recursive: true });
    writeFileSync(`${root}/${relativePath}`, text);
  }
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

/**
 * Analyzes a template of `App` importing the directives of the router, and returns its errors as the text they are
 * reported on and their message.
 */
const errorsOf = async (template: string) => {
  const source = `@import { PrefetchDirective, RouterLinkDirective } from '@xaendar/router-directives';\n${template}`;
  const analysis = await analyzeTemplate(`${root}/src/app.html`, source, new Map([[`${root}/src/app.ts`, ['App']]]));
  return getTemplateDiagnostics(analysis)
    .filter(({ category }) => category === DiagnosticCategory.Error)
    .map(({ span, message }): [text: string, message: string] => [source.slice(span.start, span.end), message]);
};

describe('getTemplateDiagnostics of the targets of the router directives, the routes registered', () => {
  it('accepts a target matching a route, a computed one and a target of the current page', async () => {
    expect(await errorsOf([
      '<a @@routerLink(to="/users/42")>a</a>',
      '<a @@routerLink(to="/users/42/edit?tab=1")>b</a>',
      '<a @@routerLink(to="{\'/users/\' + id}")>c</a>',
      '<a @@routerLink(to="{`/users/${id}/edit`}")>d</a>',
      '<a @@routerLink(to="?page=2")>e</a>',
      '<a @@prefetch(to="/users/1")>f</a>',
      '<a @@prefetch(to="{\'/users/\' + id}")>g</a>'
    ].join('\n'))).toEqual([]);
  }, TIMEOUT);

  it('reports a target matching no route, on @@routerLink and @@prefetch', async () => {
    expect(await errorsOf('<a @@routerLink(to="/users/1/delete")>a</a>\n<b @@prefetch(to="/nope")>b</b>')).toEqual([
      ['to="/users/1/delete"', 'Type \'"/users/1/delete"\' does not satisfy the expected type \'"No route matches \\"/users/1/delete\\""\'.'],
      ['to="/nope"', 'Type \'"/nope"\' does not satisfy the expected type \'"No route matches \\"/nope\\""\'.']
    ]);
  }, TIMEOUT);
});
