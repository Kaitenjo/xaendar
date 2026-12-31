import type { ExtensionDirectiveArgument, ExtensionDirectiveEditor } from '@xaendar/compiler/extension';
import type { CheckWithResult } from '@xaendar/compiler/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { routerExtension } from '../constants/router-extension.constant';
import { checkTargets, HEADER, REGISTER } from '../testing/router-project.utils';

const TIMEOUT = 120_000;
const ROUTES = `import { defineRoutes } from '@xaendar/router';
import { Home, LoadedPage } from './pages';
import { admin } from './admin.routes';
declare const Unnamed: CustomElementConstructor;
const target = String(1);
const legal = [{ path: 'terms', component: Unnamed }] as const;
export const routes = defineRoutes([
  { path: '', component: Home },
  { path: 'users/:id', load: async () => LoadedPage, children: [{ path: 'edit', component: Home }] },
  { path: 'docs/**', component: Home },
  { path: 'admin', children: admin },
  ...legal,
  { path: 'people/:id', redirectTo: '/users/:id' },
  { path: 'moved', redirectTo: target },
  { path: ':lang/guide', component: Home },
  { path: 'tools', children: [{ path: target, component: Home, children: [{ path: 'x', component: Home }] }, { path: 'fixed', component: Home }] },
  { path: 'it\\'s "odd"', component: Home },
  { path: 'ticks/\`![x](y)\`', component: Home },
  { path: '**', component: Home }
]);
${REGISTER}
`;
const FILES = {
  'src/app.routes.ts': ROUTES,
  'src/pages.ts': 'export class Home extends HTMLElement {}\nexport class LoadedPage extends HTMLElement {}\n',
  'src/admin.routes.ts': 'import { Home } from \'./pages\';\nexport const admin = [{ path: \'logs/:day/:hour\', component: Home }] as const;\n'
};

const editor: ExtensionDirectiveEditor = routerExtension.directives![0].editor!;
let context: CheckWithResult['context'];

beforeAll(async () => {
  ({ context } = await checkTargets('', FILES));
}, TIMEOUT);

/**
 * What the editor is asked of an argument.
 */
type Question = { argument: ExtensionDirectiveArgument, context: CheckWithResult['context'], offset: number, source: string };

/**
 * Asks the editor about the argument of each tag, with a `|` where the cursor rests. One project holds them all, a tag a line:
 * checking a project takes seconds.
 *
 * @param tags - The tags, each with one argument.
 * @param ask - Asks the editor about one of them.
 * @returns The answers, in the order of the tags.
 */
async function askAll<Answer>(tags: string[], ask: (question: Question) => Answer): Promise<Answer[]> {
  const lines = tags.map(tag => tag.replace('|', ''));
  const { directiveArguments, source } = await checkTargets(lines.join('\n'), FILES, 'id = 3; on = true;');
  expect(directiveArguments).toHaveLength(tags.length);
  let start = source.length - lines.join('\n').length;

  return tags.map((tag, index) => {
    const offset = start + tag.indexOf('|');
    start += lines[index].length + 1;
    // The program of the first check, whose table is read once
    return ask({ argument: directiveArguments[index].argument, context: { ...context, source }, offset, source });
  });
}

describe('hoverTarget()', () => {
  const ask = ({ argument, context, offset, source }: Question) => {
    const found = editor.hover!(argument, { ...context, offset });
    return found && [source.slice(found.span.start, found.span.end), found.contents];
  };
  const hover = (...targets: string[]) => askAll(targets.map(to => `<a @@routerLink(to="${to}")>x</a>`), ask);

  it('shows the route, the values of its parameters and what it shows', async () => {
    expect(await hover('/users/|42?tab=1', '/users/42/ed|it', '|/', '/docs/a/b|', '/docs|', '/ter|ms', '/ad|min')).toEqual([
      ['/users/42?tab=1', '**Route** `/users/:id`\n\n- `id`: `42`\n\nShows `LoadedPage`'],
      ['/users/42/edit', '**Route** `/users/:id/edit`\n\n- `id`: `42`\n\nShows `Home`'],
      ['/', '**Route** `/`\n\nShows `Home`'],
      ['/docs/a/b', '**Route** `/docs/**`\n\n- `**`: `a/b`\n\nShows `Home`'],
      ['/docs', '**Route** `/docs/**`\n\n- `**`: ` `\n\nShows `Home`'],
      ['/terms', '**Route** `/terms`'],
      ['/admin', '**Route** `/admin`']
    ]);
  }, TIMEOUT);

  it('keeps in its code span a path holding backticks', async () => {
    expect(await hover('/ticks/|`![x](y)`')).toEqual([['/ticks/`![x](y)`', '**Route** `` /ticks/`![x](y)` ``\n\nShows `Home`']]);
  }, TIMEOUT);

  it('shows where a redirect leads', async () => {
    expect(await hover('/people/|1', '/mov|ed')).toEqual([
      ['/people/1', '**Route** `/people/:id`\n\n- `id`: `1`\n\nRedirects to `/users/:id`'],
      ['/moved', '**Route** `/moved`\n\nRedirects to a computed path']
    ]);
  }, TIMEOUT);

  it('shows the code of the parameters it computes, in the string the cursor rests on', async () => {
    expect(await hover(
      '{ on ? `/admin/logs/${id}/h-${ id + 1 }|` : \'/\' }',
      '{ on ? `/admin/logs/${id}/1` : (\'/|\') }',
      '{ (\'/use|rs/\' + id) + \'/edit\' }'
    )).toEqual([
      ['`/admin/logs/${id}/h-${ id + 1 }`', '**Route** `/admin/logs/:day/:hour`\n\n- `day`: `${id}`\n- `hour`: `h-${id + 1}`\n\nShows `Home`'],
      ['\'/\'', '**Route** `/`\n\nShows `Home`'],
      ['(\'/users/\' + id) + \'/edit\'', '**Route** `/users/:id/edit`\n\n- `id`: `${id}`\n\nShows `Home`']
    ]);
  }, TIMEOUT);

  it('shows nothing on another argument, nor on one without a value', async () => {
    expect(await askAll(['<a @@routerLink(activeClass="/te|rms")>x</a>', '<a @@routerLink(t|o)>x</a>'], ask)).toEqual([undefined, undefined]);
  }, TIMEOUT);

  it('shows nothing on what names no route it knows', async () => {
    // A computed path may take `/tools/fixed`, or not
    const targets = ['?pa|ge=2', '#t|op', '../us|ers', '|', '/tools/fi|xed', '{ i|d }', '{ on ? \'/\' : nu|ll }', '{ id + \'/us|ers\' }'];

    expect(await hover(...targets, '/no|pe/../x')).toEqual([
      ...targets.map(() => undefined),
      ['/nope/../x', '**Route** `/**`\n\n- `**`: `nope/../x`\n\nShows `Home`']
    ]);
  }, TIMEOUT);
});

describe('defineTarget()', () => {
  it('leads to the path of the route, through the imports and the spreads', async () => {
    const targets = ['/users/|42', '/users/|42/edit', '/admin/logs/|1/2', '/ter|ms', '?a|'];

    expect(await askAll(targets.map(to => `<a @@prefetch(to="${to}")>x</a>`), ({ argument, context, offset, source }) =>
      editor.definition!(argument, { ...context, offset })?.map(({ fileName, span, origin }) => {
        const text = context.project.program.getSourceFile(fileName)!.text;
        return [fileName.slice(fileName.lastIndexOf('/') + 1), text.slice(span.start, span.end), source.slice(origin!.start, origin!.end)];
      })
    )).toEqual([
      [['app.routes.ts', '\'users/:id\'', '/users/42']],
      [['app.routes.ts', '\'edit\'', '/users/42/edit']],
      [['admin.routes.ts', '\'logs/:day/:hour\'', '/admin/logs/1/2']],
      [['app.routes.ts', '\'terms\'', '/terms']],
      undefined
    ]);
  }, TIMEOUT);
});

describe('colorTarget()', () => {
  const color = (...targets: string[]) => askAll(targets.map(to => `<a @@routerLink(to="${to}")>x</a>`), ({ argument, context, source }) =>
    editor.semanticTokens!(argument, context)!.map(({ span, type }) => `${source.slice(span.start, span.end)}:${type}`));

  it('tells the static segments from the values of the parameters', async () => {
    expect(await color('/users/42/edit?tab=1', '/docs/a/b', '/docs', '{ on ? `/admin/logs/${id}/h-${id}-m` : \'/users/7\' }', '{ \'/users/\' + id + \'/edit\' }')).toEqual([
      ['users:property', '42:variable', 'edit:property'],
      ['docs:property', 'a:variable', 'b:variable'],
      ['docs:property'],
      ['admin:property', 'logs:property', 'h-:variable', '-m:variable', 'users:property', '7:variable'],
      ['users:property', 'edit:property']
    ]);
  }, TIMEOUT);

  it('leaves out what it cannot place in the template, and what leads to no route', async () => {
    expect(await color('/users/a&amp;b', '{ \'/users/\\u0061\' }', '?a', '{ id }')).toEqual([[], [], [], []]);
  }, TIMEOUT);

  it('colors nothing without a table', async () => {
    const { directiveArguments, context } = await checkTargets('<a @@routerLink(to="/users")>x</a>', `${HEADER}export const routes = [];`);

    expect(editor.semanticTokens!(directiveArguments[0].argument, context)).toEqual([]);
    expect(editor.hover!(directiveArguments[0].argument, { ...context, offset: directiveArguments[0].argument.valueSpan!.start })).toBeUndefined();
  }, TIMEOUT);
});

describe('completeTarget()', () => {
  const complete = (text: string, argument = 'to') => editor.complete!({ ...context, offset: text.length, tagName: 'a', selector: 'routerLink', argument, text, span: { start: 0, end: text.length }, quote: undefined });
  const named = (text: string) => complete(text)?.map(({ name }) => name);

  it('proposes the paths of the table but for the redirects, the page not found and the ones not known', () => {
    expect(complete('')).toEqual([
      { name: '/', detail: 'Home', insert: undefined },
      { name: '/users/:id', detail: 'LoadedPage', insert: '/users/${1:id}' },
      { name: '/users/:id/edit', detail: 'Home', insert: '/users/${1:id}/edit' },
      { name: '/docs/**', detail: 'Home', insert: '/docs/${1:path}' },
      { name: '/admin', detail: undefined, insert: undefined },
      { name: '/admin/logs/:day/:hour', detail: 'Home', insert: '/admin/logs/${1:day}/${2:hour}' },
      { name: '/terms', detail: undefined, insert: undefined },
      { name: '/:lang/guide', detail: 'Home', insert: '/${1:lang}/guide' },
      { name: '/tools', detail: undefined, insert: undefined },
      { name: '/tools/fixed', detail: 'Home', insert: undefined }
    ]);
  });

  it('continues what is written, keeping the values of the parameters', () => {
    expect(named('/users/')).toEqual(['/users/:id', '/users/:id/edit']);
    expect(named('/users/42/')).toEqual(['/users/42/edit']);
    expect(named('/users/42')).toEqual(['/users/42/edit']);
    expect(named('/it')).toEqual(expect.arrayContaining(['/users/:id', '/it/guide']));
    expect(named('admin/lo')).toEqual(['admin/logs/:day/:hour', 'admin/guide']);
    expect(complete('/admin/logs/$1/')).toEqual([{ name: '/admin/logs/$1/:hour', detail: 'Home', insert: '/admin/logs/\\$1/${1:hour}' }]);
    expect(named('/docs/a/')).toEqual([]);
  });

  it('proposes nothing for another argument, a query, a fragment, a relative target nor a text written with escapes', () => {
    expect(complete('', 'activeClass')).toBeUndefined();
    expect(['?', '/users?', '/users#', './', '/a&', '/a\\'].map(text => complete(text))).toEqual(Array(6).fill(undefined));
  });

  it('proposes nothing without a table', async () => {
    const { context } = await checkTargets('', `${HEADER}export const routes = defineRoutes([]);`);

    expect(editor.complete!({ ...context, offset: 0, tagName: 'a', selector: 'routerLink', argument: 'to', text: '', span: { start: 0, end: 0 }, quote: undefined })).toBeUndefined();
  }, TIMEOUT);
});
