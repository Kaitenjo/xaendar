import { createRegistry } from '@xaendar/compiler';
import { analyzeTemplate, getTemplateDefinition, getTemplateDiagnostics, getTemplateDirectiveValueCompletions, getTemplateHover, getTemplateSemanticTokens } from '@xaendar/language-core';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DiagnosticCategory } from 'typescript';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { routerExtension } from './constants/router-extension.constant';
import { REPOSITORY, repositoryPaths } from './testing/router-project.utils';

const TIMEOUT = 120_000;

/**
 * The files of a project of an application registering its routes, whose `@xaendar/*` aliases lead to the sources of
 * the repository: the template is checked against the real `RouterLinkDirective` and `PrefetchDirective`.
 */
const FILES: Readonly<Record<string, string>> = {
  'src/app.routes.ts': [
    'import { defineRoutes } from \'@xaendar/router\';',
    'class HomePage extends HTMLElement {}',
    'class UserPage extends HTMLElement {}',
    'export const routes = defineRoutes([',
    '  { path: \'\', component: HomePage },',
    '  { path: \'users/:id\', load: async () => UserPage, children: [{ path: \'edit\', component: UserPage }] },',
    '  { path: \'**\', component: HomePage }',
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

const IMPORT = '@import { PrefetchDirective, RouterLinkDirective } from \'@xaendar/router-directives\';\n';
const registry = createRegistry([routerExtension]);
const report = vi.fn();
let root: string;

beforeAll(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-router-language-'))).replaceAll('\\', '/');
  const { compilerOptions } = JSON.parse(readFileSync(`${REPOSITORY}/tsconfig.json`, 'utf-8')) as { compilerOptions: Record<string, unknown> };
  const files: Record<string, string> = {
    ...FILES,
    'tsconfig.json': JSON.stringify({
      compilerOptions: { ...compilerOptions, rootDir: undefined, strict: true, skipLibCheck: true, paths: repositoryPaths() },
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
  expect(report).not.toHaveBeenCalled();
});

/**
 * Analyzes a template of `App` importing the directives of the router.
 */
const analyze = async (template: string, extensions: typeof registry | undefined = registry) => {
  const source = `${IMPORT}${template}`;
  return { source, analysis: await analyzeTemplate(`${root}/src/app.html`, source, new Map([[`${root}/src/app.ts`, ['App']]]), extensions) };
};

/**
 * Returns the errors of a template as the text they are reported on and their message.
 */
const errorsOf = async (template: string, extensions?: typeof registry) => {
  const { source, analysis } = await analyze(template, extensions);
  return getTemplateDiagnostics(analysis, report)
    .filter(({ category }) => category === DiagnosticCategory.Error)
    .map(({ span, message }): [text: string, message: string] => [source.slice(span.start, span.end), message]);
};

describe('the targets of the directives of the router, the routes registered', () => {
  it('are accepted when they match a route, are computed or are of the current page', async () => {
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

  it('are refused in one sentence when they match none, by the types alone without the extension', async () => {
    const template = '<a @@routerLink(to="/users/1/delete")>a</a>\n<b @@prefetch(to="/usres/1")>b</b>';

    expect(await errorsOf(template)).toEqual([
      ['/users/1/delete', 'No route matches "/users/1/delete".'],
      ['/usres/1', 'No route matches "/usres/1". Did you mean "/users/:id"?']
    ]);
    expect(await errorsOf(template, createRegistry([]))).toEqual([
      ['to="/users/1/delete"', 'Type \'"/users/1/delete"\' does not satisfy the expected type \'"No route matches \\"/users/1/delete\\""\'.'],
      ['to="/usres/1"', 'Type \'"/usres/1"\' does not satisfy the expected type \'"No route matches \\"/usres/1\\""\'.']
    ]);
  }, TIMEOUT);
});

describe('the editor of the targets', () => {
  it('completes a target while it is written, in a template that does not compile', async () => {
    const complete = (written: string) => getTemplateDirectiveValueCompletions(`${root}/src/app.html`, `${IMPORT}${written}`, IMPORT.length + written.length, registry, report);

    expect((await complete('<a @@routerLink(to="/us'))?.map(({ name, snippet, detail }) => [name, snippet, detail])).toEqual([['/users/:id', '/users/${1:id}', 'UserPage'], ['/users/:id/edit', '/users/${1:id}/edit', 'UserPage']]);
    expect((await complete('<a @@prefetch(to="{ id ? \'/users/42/'))?.map(({ name }) => name)).toEqual(['/users/42/edit']);
  }, TIMEOUT);

  it('shows the route of a target, leads to it and colors its segments', async () => {
    const { source, analysis: { analysis } } = await analyze('<a @@routerLink(to="/users/42")>a</a><a @@prefetch(to="{`/users/${id}/edit`}")>b</a>');
    const offset = source.indexOf('42');
    const [definition] = getTemplateDefinition(analysis!, offset, report);

    expect(getTemplateHover(analysis!, offset, report)).toEqual({ contents: '**Route** `/users/:id`\n\n- `id`: `42`\n\nShows `UserPage`', span: { start: offset - 7, end: offset + 2 } });
    expect(definition.fileName).toBe(`${root}/src/app.routes.ts`);
    expect(FILES['src/app.routes.ts'].slice(definition.span.start, definition.span.end)).toBe('\'users/:id\'');
    // The code of a computed part keeps what TypeScript shows of it
    expect(getTemplateHover(analysis!, source.indexOf('id}'), report)?.contents).toContain('id: string');
    expect(getTemplateSemanticTokens(analysis!, report).map(({ span, type }) => `${source.slice(span.start, span.end)}:${type}`)).toEqual(expect.arrayContaining(['users:property', '42:variable', 'edit:property']));
  }, TIMEOUT);
});
