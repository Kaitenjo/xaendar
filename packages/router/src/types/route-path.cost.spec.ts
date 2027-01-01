import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * The routes of a table, and as many targets of `RouteTarget` as there are links in an application.
 */
const ROUTES = 200;
const LINKS = 60;

/**
 * What the types take from the library of TypeScript, which is long to read.
 */
const LIB = `interface Array<T> { readonly length: number; [index: number]: T } interface ReadonlyArray<T> { readonly length: number; readonly [index: number]: T }
interface String {} interface Number {} interface Boolean {} interface Object {} interface Function {} interface RegExp {} interface IArguments {} interface CallableFunction {} interface NewableFunction {}
type Readonly<T> = { readonly [Key in keyof T]: T[Key] }; type Record<Key extends string, T> = { [Name in Key]: T }; type Exclude<T, Out> = T extends Out ? never : T;`;

/**
 * Checks the targets of a table with TypeScript.
 *
 * @param table - Makes the table of the given routes.
 * @param base - What the targets start with.
 * @param target - What a target extends.
 * @returns How many types it instantiated, and the errors.
 */
function check(table: (routes: string) => string, base: string, target = 'string'): { readonly instantiations: number, readonly errors: readonly string[] } {
  const numbers = Array.from({ length: ROUTES }, (_, index) => index);
  const files: Record<string, string> = {
    '/lib.d.ts': LIB,
    '/route-path.type.ts': readFileSync(resolve(import.meta.dirname, 'route-path.type.ts'), 'utf-8'),
    '/app.ts': `import type { ProposedTarget, RouteTarget } from './route-path.type';
type Routes = ${table(numbers.map(index => `{ readonly path: 'section-${index % 20}/page-${index}' }`).join(', '))};
declare function navigate<const Target extends ${target}>(target: RouteTarget<Target, Routes>): void;
${numbers.slice(0, LINKS).map(index => `navigate('${base}/section-${index % 20}/page-${index}?from=${index}');`).join('\n')}
navigate('${base}/section-0/nope');`
  };
  const host: ts.CompilerHost = {
    fileExists: name => name in files,
    readFile: name => files[name],
    getSourceFile: (name, version) => name in files ? ts.createSourceFile(name, files[name], version) : undefined,
    getDefaultLibFileName: () => '/lib.d.ts',
    getCurrentDirectory: () => '/',
    getCanonicalFileName: name => name,
    getNewLine: () => '\n',
    useCaseSensitiveFileNames: () => true,
    writeFile: () => {}
  };
  const program = ts.createProgram(['/app.ts'], { strict: true, noEmit: true, types: [], target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler }, host);
  const errors = program.getSemanticDiagnostics(program.getSourceFile('/app.ts')).map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, '\n'));
  return { instantiations: program.getInstantiationCount(), errors };
}

describe('the cost of RouteTarget', () => {
  const error = (base: string): string => `Argument of type '"${base}/section-0/nope"' is not assignable to parameter of type '"No route matches \\"${base}/section-0/nope\\""'.`;
  const root = check(routes => `readonly [${routes}]`, '');

  it.each([
    ['a parameter', ':lang', '/en'],
    ['a static segment', 'admin', '/admin'],
    ['several segments', ':lang/shop', '/en/shop']
  ])('stays the one of a table with its routes at the root when they are all below %s', (_below, path, base) => {
    const { instantiations, errors } = check(routes => `readonly [{ readonly path: '${path}'; readonly children: readonly [${routes}] }]`, base);

    expect([root.errors, errors]).toEqual([[error('')], [error(base)]]);
    // matched against every route of the table, the targets would cost ten times as much
    expect(instantiations).toBeLessThan(root.instantiations * 2);
  });

  it('stays nearly the same with the paths of the table proposed', () => {
    const { instantiations, errors } = check(routes => `readonly [${routes}]`, '', 'ProposedTarget<Routes>');

    expect(errors).toEqual([error('')]);
    // matched one by one, the paths proposed would cost more than the targets
    expect(instantiations).toBeLessThan(root.instantiations * 1.2);
  });
});
