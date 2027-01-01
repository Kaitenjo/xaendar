import { checkModuleWith } from '@xaendar/compiler/testing';
import { describe, expect, it } from 'vitest';
import { checkRoutes } from '../../testing/check-routes';
import { routerExtension } from '../constants/router-extension.constant';
import { REGISTER } from '../testing/router-project.utils';

const IMPORT = 'import { defineRoutes, provideRouter } from \'@xaendar/router\';\n';

/**
 * Checks a module, and returns the text each problem is on with its message.
 */
function check(code: string, fileName = '/src/app.routes.ts'): [text: string, message: string][] {
  return checkModuleWith([routerExtension], { code, fileName }).map(({ message, severity, span }) => {
    expect(severity).toBe('warning');
    return [code.slice(span!.start, span!.end), message];
  });
}

/**
 * Checks a table registered by its module, which no other nests.
 */
const checkTable = (elements: string, before = '') => check(`${IMPORT}${before}export const routes = defineRoutes([${elements}]);\n${REGISTER}`);

describe('checkRoutesModule()', () => {
  it('warns about the mistakes checkRoutes finds, on the path or the redirectTo having them', () => {
    const table = `[
      { path: 'users/:id', component: Page, children: [{ path: 'edit' }, { path: \`edit\` }, { path: ':tab', redirectTo: '/users/:id/:tab' }] },
      { path: ('users/:name' as const) },
      { path: 'docs/**/intro' },
      { 'path': 'docs/more' },
      { path: 'old/:id', redirectTo: '/users/:user' },
      { path: 'blog', redirectTo: \`/news/**\` },
      { path: 'items/:id?', component: Page },
      { path: '**' }
    ]`;
    const problems = checkRoutes(new Function('Page', `return ${table.replace(' as const', '')}`)(class {}));

    expect(problems.map(({ kind }) => kind)).toEqual(['duplicate', 'duplicate', 'wildcard', 'unreachable', 'redirect', 'redirect', 'parameter']);
    expect(checkTable(table.slice(1, -1))).toEqual([
      ['`edit`', problems[0].message],
      ['(\'users/:name\' as const)', problems[1].message],
      ['\'docs/**/intro\'', problems[2].message],
      ['\'docs/more\'', problems[3].message],
      ['\'/users/:user\'', problems[4].message],
      ['`/news/**`', problems[5].message],
      ['\'items/:id?\'', problems[6].message]
    ]);
  });

  it('finds defineRoutes under another name, in a namespace, nested in a table and given as a constant', () => {
    const twice = '[{ path: \'a\' }, { path: \'a\' }]';
    const duplicate: [string, string] = ['\'a\'', '"/a": the same path as a route before it, which always matches first'];

    expect(check(`import { defineRoutes as table } from "@xaendar/router";\nexport default table(${twice} as const);`)).toEqual([duplicate]);
    expect(check(`import * as router from '@xaendar/router';\nrouter.provideRouter(router.defineRoutes(${twice} satisfies unknown[]));`, '/src/main.js')).toEqual([duplicate]);
    expect(checkTable(`{ path: 'b', children: defineRoutes(${twice}) }`)).toEqual([['\'a\'', '"/b/a": the same path as a route before it, which always matches first']]);
  });

  it('checks nothing else', () => {
    const twice = '([{ path: \'a\' }, { path: \'a\' }]);';

    expect(check(`import { defineRoutes } from './mine';\nimport '@xaendar/router';\nimport router from '@xaendar/router';\ndefineRoutes${twice}\nrouter.defineRoutes${twice}`)).toEqual([]);
    expect(check(`import * as router from '@xaendar/router';\nrouter.other${twice}\nother.defineRoutes${twice}\nrouter.a.defineRoutes${twice}\n(() => 1)${twice}`)).toEqual([]);
    expect(check(`import { Router } from '@xaendar/router';\nconst twice = ${twice}`)).toEqual([]);
    expect(check(`${IMPORT}defineRoutes(table);\ndefineRoutes();\nexport { defineRoutes };`)).toEqual([]);
  });

  it.each([
    ['a computed path', '{ path: PATH }, { path: PATH }, { path }, { path }, { [key]: \'a\' }, {}'],
    ['a spread table', '...before, { path: \'a\' }, ...after, admin, on ? { path: \'a\' } : { path: \'b\' }, { path: \'\' }, ...last'],
    ['a path a spread may replace', '{ path: \'a\' }, { path: \'a\', ...route }, { path: \'a\', [key]: 1 }'],
    ['a guard', '{ path: \'a\', canMatch: [on] }, { path: \'a\', canMatch }, { path: \'a\', canMatch() {} }, { path: \'a\' }'],
    ['what may be a guard', '{ ...route, path: \'a\' }, { path: \'a\' }'],
    ['the nested routes it does not know', '{ path: \'a\' }, { path: \'a\', children: admin }, { path: \'a\', children: [...admin] }, { path: \'a\', children }, { ...route, path: \'a\' }, { path: \'a\', redirectTo: undefined, children: [{ path: \'b\' }] }'],
    ['a computed redirect', '{ path: \'a\', redirectTo: `/${b}/:id` }, { path: \'b\', redirectTo }, { path: \'c\', redirectTo: \'/c/\' + \':id\' }']
  ])('never warns about %s', (_, elements) => {
    expect(checkTable(elements)).toEqual([]);
  });

  it('still tells what is wrong beside what it does not know', () => {
    expect(checkTable('...before, { path: \'a\' }, ...after, { path: \'a\' }').map(([text]) => text)).toEqual(['\'a\'']);
    expect(checkTable('{ path: \'a\' }, { path: \'a\', redirectTo: PATH }').map(([text]) => text)).toEqual(['\'a\'']);
    expect(checkTable('{ path: \'a\', children: [...before, { path: \'b\' }, { path: \'b\' }] }').map(([text]) => text)).toEqual(['\'b\'']);
  });

  it('tells a parameter no path gives only in a table no other nests', () => {
    const table = 'defineRoutes([{ path: \'old\', redirectTo: \'/:lang/new\' }, { path: \'blog\', redirectTo: \'/news/**\' }])';

    expect(check(`${IMPORT}export const nested = ${table};`).map(([text]) => text)).toEqual(['\'/news/**\'']);
    expect(check(`${IMPORT}export const nested = ${table};\nexport const routes = defineRoutes([]);\n${REGISTER}`).map(([text]) => text)).toEqual(['\'/news/**\'']);
    expect(check(`${IMPORT}provideRouter(${table});`).map(([text]) => text)).toEqual(['\'/:lang/new\'', '\'/news/**\'']);
    expect(check(`${IMPORT}const routes = ${table};\n${REGISTER}`).map(([text]) => text)).toEqual(['\'/:lang/new\'', '\'/news/**\'']);
    expect(check(`${IMPORT}const { routes } = ${table};\n${REGISTER}`).map(([text]) => text)).toEqual(['\'/news/**\'']);
  });
});
