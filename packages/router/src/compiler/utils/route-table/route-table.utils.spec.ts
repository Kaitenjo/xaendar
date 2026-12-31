import { describe, expect, it } from 'vitest';
import { checkTargets, HEADER, REGISTER } from '../../testing/router-project.utils';
import { matchTarget } from '../target-match/target-match.utils';
import { findShownClass, isCatchAll, listTargetRoutes, readRouteTable } from './route-table.utils';

/**
 * Reads the table a module registers.
 */
async function read(routes: string) {
  const { context: { project } } = await checkTargets('', `${HEADER}${routes}\n${REGISTER}`);
  return { project, table: readRouteTable(project) };
}

describe('readRouteTable()', () => {
  it('reads the routes from the types, whatever the code writes the table with, once for a program', async () => {
    const { project, table } = await read(`
      type Mapped = { readonly [Name in 'path']: 'mapped' };
      const list: readonly ({ readonly path: 'a' | '/b/' } | { readonly path: 'c', readonly children?: readonly { readonly path: 'd' }[] })[] = [];
      export const routes = [...list, {} as Mapped, { title: 'none' }, { path: 'e', children: 1, component: UserPage, load: undefined }, { path: 'f', load: async () => UserPage }, { path: 'g', load: 1 }] as const;
    `);

    expect([...table!.infos.values()].map(({ pattern }) => pattern).sort()).toEqual(['/a', '/b', '/c', '/c/d', '/e', '/f', '/g', '/mapped']);
    expect(readRouteTable(project)).toBe(table);
    const byPattern = new Map(listTargetRoutes(table!).map(route => [route.pattern, route]));
    expect(byPattern.get('/mapped')!.declaration).toBeUndefined();
    expect(byPattern.get('/e')!.declaration).toBeDefined();
    expect(['/a', '/e', '/f', '/g'].map(pattern => findShownClass(byPattern.get(pattern)!, project))).toEqual([undefined, 'UserPage', 'UserPage', undefined]);
  });

  it('reads none when the types check nothing', async () => {
    expect((await read('declare const path: string;\nexport const routes = defineRoutes([{ path, component: Page }, { path: \'a\', component: Page }]);')).table).toBeUndefined();
    expect((await read('export const routes = 1;')).table?.records).toEqual([]);
    // As while the module of the routes has a syntax error
    expect((await read('export const routes = missing;')).table?.records).toEqual([]);
    expect(readRouteTable((await checkTargets('', `${HEADER}export const routes = defineRoutes([]);`)).context.project)).toBeUndefined();
  });

  it('leaves the page not found, the redirects and the computed paths out of what a target may name', async () => {
    const { table } = await read(`declare const path: string;
      export const routes = defineRoutes([
        { path: '', component: Page, children: [{ path: '', component: UserPage }] }, { path: 'a', redirectTo: '/b' }, { path: 'docs/**', component: Page },
        { path: 'b', component: Page, children: [{ path, component: Page }] }, { path: ':lang/**', component: Page }, { path: '**', component: Page }
      ]);`);

    expect(listTargetRoutes(table!).map(({ pattern, segments }) => [pattern, segments])).toEqual([['/', []], ['/docs/**', ['docs', '**']], ['/b', ['b']]]);
    expect([...table!.infos.values()].filter(isCatchAll).map(({ pattern }) => pattern)).toEqual(['/:lang/**', '/**']);
  });

  it('gives the target of the root the page not found when no other route takes it', async () => {
    const { table } = await read('export const routes = defineRoutes([{ path: \'a\', component: Page }, { path: \'**\', component: Page }]);');

    expect(matchTarget('/', table!)).toMatchObject({ route: { pattern: '/**' }, segments: [{ name: '**', start: 1, end: 1 }] });
    expect(matchTarget('/a/b', table!)).toMatchObject({ route: { pattern: '/**' }, segments: [{ name: '**', start: 1, end: 4 }] });
  });
});
