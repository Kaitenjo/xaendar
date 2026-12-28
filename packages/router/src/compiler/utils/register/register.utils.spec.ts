import * as typescript from 'typescript';
import { describe, expect, it } from 'vitest';
import { findRegistration } from './register.utils';

const find = (code: string) => findRegistration(typescript.createSourceFile('/src/app.routes.ts', code, typescript.ScriptTarget.Latest, true), typescript);

describe('findRegistration()', () => {
  it('finds the constant a module registers, once for each version of the file', () => {
    const file = typescript.createSourceFile('/src/app.routes.ts', 'export const a = 1;\ndeclare module \'@xaendar/router\' { type X = 1; interface RouteMeta {} interface Register { other: 1; readonly routes: typeof routes } }', typescript.ScriptTarget.Latest, true);
    const registration = findRegistration(file, typescript);

    expect(registration).toEqual({ name: expect.objectContaining({ text: 'Register' }), constant: 'routes' });
    expect(findRegistration(file, typescript)).toBe(registration);
  });

  it('gives no constant for another type', () => {
    for (const type of [': readonly []', ': typeof app.routes', '']) {
      expect(find(`declare module '@xaendar/router' { interface Register { routes${type} } }`)).toMatchObject({ constant: undefined });
    }
  });

  it('finds nothing elsewhere', () => {
    expect(find('interface Register { routes: typeof routes }\ndeclare module \'other\' { interface Register { routes: typeof routes } }\nnamespace A {}\ndeclare module \'@xaendar/router\';')).toBeUndefined();
    expect(find('declare module \'@xaendar/router\' { interface Register { routes(): void; [\'routes\']: 1 } }')).toBeUndefined();
  });
});
