import { toPascalCase } from '@xaendar/common';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createDirectory } from '../../../utils/directory/directory.utils';

/**
 * The names a guard may have: lowercase words separated by hyphens, which name its file and, in camelCase, its
 * function.
 */
const GUARD_NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

/**
 * Generates a guard of `@xaendar/router`: `<name>.guard.ts`, a `CanActivate` function letting every navigation go,
 * and `<name>.guard.spec.ts`, calling it alone with `guardContext` of `@xaendar/router/testing`.
 *
 * Exits the process with code `1` when the name is no valid one, or when the guard exists and `force` is not set.
 *
 * @param name - The name of the guard (`auth`, `has-role`), its `-guard` ending dropped.
 * @param path - The folder the files are written in, created with its missing parents.
 * @param force - Whether to replace an existing guard.
 */
export function generateGuard(name: string, path: string, force?: boolean): void {
  name = name.replace(/-guard$/, '');
  if (!GUARD_NAME.test(name)) {
    console.error(`✖  Invalid guard name "${name}": use lowercase words separated by hyphens (auth, has-role).`);
    process.exit(1);
  }

  const file = join(path, `${name}.guard.ts`);
  if (existsSync(file) && !force) {
    console.error(`✖  Guard "${name}" already exists.`);
    process.exit(1);
  }

  if (!existsSync(path)) {
    createDirectory(path);
  }

  const pascal = toPascalCase(name);
  const guard = `${pascal[0].toLowerCase()}${pascal.slice(1)}Guard`;
  writeFileSync(file, guardTemplate(guard), 'utf8');
  writeFileSync(join(path, `${name}.guard.spec.ts`), specTemplate(name, guard), 'utf8');

  console.log();
  console.log(`✔  Guard "${name}" generated: declare it in the canActivate of a route, with withGuards() among the features of the router`);
}

/**
 * Generates the source of a guard.
 *
 * @param guard - The name of its function.
 * @returns The TypeScript source.
 */
function guardTemplate(guard: string): string {
  return `import type { CanActivate } from '@xaendar/router';

/**
 * Declared in the \`canActivate\` of a route (\`canActivate: [${guard}]\`), with \`withGuards()\` among the features of the
 * router: \`true\` lets the navigation go on, \`false\` refuses it, a path redirects it. Its parameter, \`context\`, tells the
 * URL the navigation goes to, its parameters and its query.
 */
export const ${guard}: CanActivate = () => {
  return true;
};
`;
}

/**
 * Generates the spec of a guard, calling it alone.
 *
 * @param name - The name of the guard, which names its file.
 * @param guard - The name of its function.
 * @returns The TypeScript source.
 */
function specTemplate(name: string, guard: string): string {
  return `import { guardContext } from '@xaendar/router/testing';
import { describe, expect, it } from 'vitest';
import { ${guard} } from './${name}.guard';

describe('${guard}', () => {
  it('lets the navigation go on', () => {
    expect(${guard}(guardContext({ url: '/' }))).toBe(true);
  });
});
`;
}
