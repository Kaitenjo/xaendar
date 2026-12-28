import { describe, expect, it } from 'vitest';
import { checkTargets, HEADER, REGISTER } from '../testing/router-project.utils';

const TIMEOUT = 60_000;
const ROUTES = `${HEADER}export const routes = defineRoutes([
  { path: '', component: Page },
  { path: 'users', component: Page },
  { path: 'users/:id', component: Page, children: [{ path: 'edit', component: Page }] },
  { path: 'über-uns', component: Page },
  { path: '%C3%A9t%C3%A9', component: Page },
  { path: 'docs/**', component: Page },
  { path: 'people/:id', redirectTo: '/users/:id' },
  { path: ':lang/guide', component: Page },
  { path: '**', component: Page }
]);
${REGISTER}
`;
const MEMBERS = 'on = Math.random() > 1; id = 3; name = String(1); tab: \'posts\' | \'likes\' = \'posts\'; either!: \'/users\' | \'/nope\' | null; computed!: string;';

/**
 * Targets of every kind, as the template writes the value of `to`.
 */
const TARGETS = [
  '', '/', '/users', 'users', '//users//', '/users/42', '/users/42/', '/users/42/edit', '/users/42/edit?tab=1#top', '/users?x=/nope', '/users#/nope',
  '?page=2', '#top', '.', '..', './edit', '../users', '.?a', '.well-known/x', '/./users',
  '/docs', '/docs/', '/docs/a/b/c', '/people/1', '/people', '/it/guide', '/guide',
  '/über-uns', '/%C3%BCber-uns', '/été', '/%C3%A9t%C3%A9', '/a b', '/nope', '/usres/42', '/users/42/delete', '/Users', 'https://example.com/users', '/users/a&amp;b', '/n&amp;b',
  '{ computed }', '{ either }', '{ null }', '{ on ? \'/users\' : \'/\' }', '{ on ? \'/users\' : \'/usrs\' }', '{ on ? \'/x\' : \'/y\' }', '{ on && \'/nope\' || null }', '{ (\'/nope\') }',
  '{ `/users/${id}` }', '{ `/users/${id}/edit` }', '{ `/usrs/${id}` }', '{ `/${name}/guide` }', '{ `/${name}/nope` }', '{ `/user-${id}` }', '{ `/users/${id}/${tab}` }', '{ `/users?tab=${tab}` }', '{ `/${tab}` }',
  '{ \'/users/\' + id }', '{ \'/nope/\' + id }', '{ 3 }'
];

describe('checkTarget()', () => {
  it('refuses the targets the type refuses, all of them and no other, with one sentence for each', async () => {
    const template = TARGETS.map((target, index) => `<a @@${index % 2 ? 'prefetch' : 'routerLink'}(to="${target}")>x</a>`).join('\n');
    const types = await checkTargets(template, ROUTES, MEMBERS, false);
    const checked = await checkTargets(template, ROUTES, MEMBERS);
    // The arguments with errors, by the line of the template
    const linesOf = ({ diagnostics, source }: typeof types) => [...new Set(diagnostics.map(({ span }) => source.slice(0, span!.start).split('\n').length - 2))].map(line => TARGETS[line]);

    expect(linesOf(types)).toEqual([
      '/users/42/delete', '/nope', '/usres/42', '/Users', 'https://example.com/users', '/n&amp;b', '.well-known/x', '/./users', '/guide', '/%C3%BCber-uns', '/été', '/a b',
      '/people', '{ null }', '{ either }', '{ on ? \'/users\' : \'/usrs\' }', '{ on ? \'/x\' : \'/y\' }', '{ on && \'/nope\' || null }', '{ (\'/nope\') }',
      '{ `/usrs/${id}` }', '{ `/${name}/nope` }', '{ `/user-${id}` }', '{ `/users/${id}/${tab}` }', '{ `/${tab}` }', '{ 3 }'
    ].sort((a, b) => TARGETS.indexOf(a) - TARGETS.indexOf(b)));
    expect(linesOf(checked).sort()).toEqual(linesOf(types).sort());
    // Every type error on a target became one sentence: the ones left are about values that are no text
    expect(checked.diagnostics.filter(({ extension }) => !extension).map(({ message }) => message)).toEqual([expect.stringContaining('constraint'), expect.stringContaining('constraint')]);
  }, TIMEOUT);

  it('says it in a sentence on the string written, with the route meant when one is really close', async () => {
    const messagesOf = async (target: string) => {
      const { diagnostics, source } = await checkTargets(`<a @@routerLink(to="${target}")>x</a>`, ROUTES, MEMBERS);
      return diagnostics.map(({ message, span, severity, extension }) => {
        expect({ severity, extension }).toEqual({ severity: 'error', extension: '@xaendar/router' });
        return [source.slice(span!.start, span!.end), message];
      });
    };

    expect(await messagesOf('/usres/42')).toEqual([['/usres/42', 'No route matches "/usres/42". Did you mean "/users/:id"?']]);
    expect(await messagesOf('/users/42/eidt?a=1')).toEqual([['/users/42/eidt?a=1', 'No route matches "/users/42/eidt?a=1". Did you mean "/users/:id/edit"?']]);
    expect(await messagesOf('/Users')).toEqual([['/Users', 'No route matches "/Users". Did you mean "/users"?']]);
    expect(await messagesOf('/été')).toEqual([['/été', 'No route matches "/été". Did you mean "/%C3%A9t%C3%A9"?']]);
    expect(await messagesOf('/dosc/intro')).toEqual([['/dosc/intro', 'No route matches "/dosc/intro". Did you mean "/docs/**"?']]);
    expect(await messagesOf('/nope')).toEqual([['/nope', 'No route matches "/nope".']]);
    expect(await messagesOf('/poeple/1')).toEqual([['/poeple/1', 'No route matches "/poeple/1".']]);
    expect(await messagesOf('{ on ? \'/x\' : \'/usrs\' }')).toEqual([['\'/x\'', 'No route matches "/x".'], ['\'/usrs\'', 'No route matches "/usrs". Did you mean "/users"?']]);
    expect(await messagesOf('{ `/usrs/${ id }` }')).toEqual([['`/usrs/${ id }`', 'No route matches "/usrs/${number}". Did you mean "/users/:id"?']]);
    expect(await messagesOf('{ `/users/${id}/${id}` }')).toEqual([['`/users/${id}/${id}`', 'No route matches "/users/${number}/${number}".']]);
    expect(await messagesOf('{ either }')).toEqual([['either', 'No route matches "/nope".']]);
  }, TIMEOUT);

  it('says nothing of the other arguments, nor without a table the types check', async () => {
    const template = '<a @@routerLink(to="/nope" activeClass="/nope")>x</a><a @@prefetch(to="/nope")>x</a>';

    expect((await checkTargets(template.replace('to="/nope"', 'to="/users"'), ROUTES)).diagnostics).toHaveLength(1);
    expect((await checkTargets('<a @@routerLink(to)>x</a>', ROUTES)).diagnostics.map(({ message }) => message)).toEqual([expect.stringContaining('Property "to" needs a value')]);
    expect((await checkTargets(template, `${HEADER}export const routes = defineRoutes([{ path: 'users', component: Page }]);`)).diagnostics).toEqual([]);
    expect((await checkTargets(template, `${HEADER}const path = String(1);\nexport const routes = defineRoutes([{ path: 'users', component: Page }, { path, component: Page }]);\n${REGISTER}`)).diagnostics).toEqual([]);
    expect((await checkTargets(template, `${HEADER}export const routes = defineRoutes([{ path: '**', component: Page }]);\n${REGISTER}`)).diagnostics).toEqual([]);
  }, TIMEOUT);
});
