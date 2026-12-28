import type { ExtensionDirectiveArgument, ExtensionDirectiveEditor } from '@xaendar/compiler/extension';
import type { CheckWithResult } from '@xaendar/compiler/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { routerExtension } from '../constants/router-extension.constant';
import { checkTargets, HEADER, REGISTER } from '../testing/router-project.utils';

const TIMEOUT = 60_000;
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
 * Reads the argument of a template, with a `|` where the cursor rests.
 */
async function read(written: string): Promise<{ argument: ExtensionDirectiveArgument, context: CheckWithResult['context'], offset: number, source: string }> {
  const { directiveArguments, source } = await checkTargets(written.replace('|', ''), FILES, 'id = 3; on = true;');
  const [{ argument }] = directiveArguments;
  // The program of the first check, whose table is read once
  return { argument, context: { ...context, source }, offset: source.length - written.length + 1 + written.indexOf('|'), source };
}

describe('hoverTarget()', () => {
  const hover = async (to: string) => {
    const { argument, context, offset, source } = await read(`<a @@routerLink(to="${to}")>x</a>`);
    const found = editor.hover!(argument, { ...context, offset });
    return found && [source.slice(found.span.start, found.span.end), found.contents];
  };

  it('shows the route, the values of its parameters and what it shows', async () => {
    expect(await hover('/users/|42?tab=1')).toEqual(['/users/42?tab=1', '**Route** `/users/:id`\n\n- `id`: `42`\n\nShows `LoadedPage`']);
    expect(await hover('/users/42/ed|it')).toEqual(['/users/42/edit', '**Route** `/users/:id/edit`\n\n- `id`: `42`\n\nShows `Home`']);
    expect(await hover('|/')).toEqual(['/', '**Route** `/`\n\nShows `Home`']);
    expect(await hover('/docs/a/b|')).toEqual(['/docs/a/b', '**Route** `/docs/**`\n\n- `**`: `a/b`\n\nShows `Home`']);
    expect(await hover('/docs|')).toEqual(['/docs', '**Route** `/docs/**`\n\n- `**`: ``\n\nShows `Home`']);
    expect(await hover('/ter|ms')).toEqual(['/terms', '**Route** `/terms`']);
    expect(await hover('/ad|min')).toEqual(['/admin', '**Route** `/admin`']);
  }, TIMEOUT);

  it('shows where a redirect leads', async () => {
    expect(await hover('/people/|1')).toEqual(['/people/1', '**Route** `/people/:id`\n\n- `id`: `1`\n\nRedirects to `/users/:id`']);
    expect(await hover('/mov|ed')).toEqual(['/moved', '**Route** `/moved`\n\nRedirects to a computed path']);
  }, TIMEOUT);

  it('shows the code of the parameters it computes, in the string the cursor rests on', async () => {
    expect(await hover('{ on ? `/admin/logs/${id}/h-${ id + 1 }|` : \'/\' }')).toEqual(['`/admin/logs/${id}/h-${ id + 1 }`', '**Route** `/admin/logs/:day/:hour`\n\n- `day`: `${id}`\n- `hour`: `h-${id + 1}`\n\nShows `Home`']);
    expect(await hover('{ on ? `/admin/logs/${id}/1` : (\'/|\') }')).toEqual(['\'/\'', '**Route** `/`\n\nShows `Home`']);
    expect(await hover('{ (\'/use|rs/\' + id) + \'/edit\' }')).toEqual(['(\'/users/\' + id) + \'/edit\'', '**Route** `/users/:id/edit`\n\n- `id`: `${id}`\n\nShows `Home`']);
  }, TIMEOUT);

  it('shows nothing on another argument, nor on one without a value', async () => {
    const hoverOn = async (written: string) => {
      const { argument, context, offset } = await read(written);
      return editor.hover!(argument, { ...context, offset });
    };

    expect(await hoverOn('<a @@routerLink(activeClass="/te|rms")>x</a>')).toBeUndefined();
    expect(await hoverOn('<a @@routerLink(t|o)>x</a>')).toBeUndefined();
  }, TIMEOUT);

  it('shows nothing on what names no route it knows', async () => {
    expect(await hover('?pa|ge=2')).toBeUndefined();
    expect(await hover('#t|op')).toBeUndefined();
    expect(await hover('../us|ers')).toBeUndefined();
    expect(await hover('|')).toBeUndefined();
    // A computed path may take it, or not
    expect(await hover('/tools/fi|xed')).toBeUndefined();
    expect(await hover('/no|pe/../x')).toEqual(['/nope/../x', '**Route** `/**`\n\n- `**`: `nope/../x`\n\nShows `Home`']);
    expect(await hover('{ i|d }')).toBeUndefined();
    expect(await hover('{ on ? \'/\' : nu|ll }')).toBeUndefined();
    expect(await hover('{ id + \'/us|ers\' }')).toBeUndefined();
  }, TIMEOUT);
});

describe('defineTarget()', () => {
  const define = async (to: string) => {
    const { argument, context, offset, source } = await read(`<a @@prefetch(to="${to}")>x</a>`);
    return editor.definition!(argument, { ...context, offset })?.map(({ fileName, span, origin }) => {
      const text = context.project.program.getSourceFile(fileName)!.text;
      return [fileName.slice(fileName.lastIndexOf('/') + 1), text.slice(span.start, span.end), source.slice(origin!.start, origin!.end)];
    });
  };

  it('leads to the path of the route, through the imports and the spreads', async () => {
    expect(await define('/users/|42')).toEqual([['app.routes.ts', '\'users/:id\'', '/users/42']]);
    expect(await define('/users/|42/edit')).toEqual([['app.routes.ts', '\'edit\'', '/users/42/edit']]);
    expect(await define('/admin/logs/|1/2')).toEqual([['admin.routes.ts', '\'logs/:day/:hour\'', '/admin/logs/1/2']]);
    expect(await define('/ter|ms')).toEqual([['app.routes.ts', '\'terms\'', '/terms']]);
    expect(await define('?a|')).toBeUndefined();
  }, TIMEOUT);
});

describe('colorTarget()', () => {
  const color = async (to: string) => {
    const { argument, context, source } = await read(`<a @@routerLink(to="${to}")>x</a>`);
    return editor.semanticTokens!(argument, context)!.map(({ span, type }) => `${source.slice(span.start, span.end)}:${type}`);
  };

  it('tells the static segments from the values of the parameters', async () => {
    expect(await color('/users/42/edit?tab=1')).toEqual(['users:property', '42:variable', 'edit:property']);
    expect(await color('/docs/a/b')).toEqual(['docs:property', 'a:variable', 'b:variable']);
    expect(await color('/docs')).toEqual(['docs:property']);
    expect(await color('{ on ? `/admin/logs/${id}/h-${id}-m` : \'/users/7\' }')).toEqual(['admin:property', 'logs:property', 'h-:variable', '-m:variable', 'users:property', '7:variable']);
    expect(await color('{ \'/users/\' + id + \'/edit\' }')).toEqual(['users:property', 'edit:property']);
  }, TIMEOUT);

  it('leaves out what it cannot place in the template, and what leads to no route', async () => {
    expect(await color('/users/a&amp;b')).toEqual([]);
    expect(await color('{ \'/users/\\u0061\' }')).toEqual([]);
    expect(await color('?a')).toEqual([]);
    expect(await color('{ id }')).toEqual([]);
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
