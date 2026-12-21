import { describe, expect, it } from 'vitest';
import { type ClassDeclaration, createSourceFile, isClassDeclaration, ScriptTarget } from 'typescript';
import { findExportName } from './export-name.utils';

/**
 * Finds the export name of the class `Foo` of a module.
 */
function exportNameOf(code: string): string | undefined {
  const sourceFile = createSourceFile('/src/foo.ts', code, ScriptTarget.Latest, true);
  const klass = sourceFile.statements.find((statement): statement is ClassDeclaration => isClassDeclaration(statement) && statement.name?.text === 'Foo')!;
  return findExportName(sourceFile, klass);
}

describe('findExportName()', () => {
  it('reads the export modifiers of the class, decorated or not', () => {
    expect(exportNameOf('export class Foo {}')).toBe('Foo');
    expect(exportNameOf('@Deco() export class Foo {}')).toBe('Foo');
    expect(exportNameOf('export @Deco() class Foo {}')).toBe('Foo');
    expect(exportNameOf('export default class Foo {}')).toBe('default');
    expect(exportNameOf('@Deco() export default class Foo {}')).toBe('default');
  });

  it('reads an export of the class by a later statement of its module', () => {
    expect(exportNameOf('class Foo {}\nexport default Foo;')).toBe('default');
    expect(exportNameOf('class Foo {}\nexport { Foo };')).toBe('Foo');
    expect(exportNameOf('class Foo {}\nexport { Bar, Foo as FooComponent };')).toBe('FooComponent');
  });

  it('gives undefined for a class its module does not export', () => {
    expect(exportNameOf('@Deco() class Foo {}')).toBeUndefined();
    expect(exportNameOf('class Foo {}\nexport = Foo;')).toBeUndefined();
    expect(exportNameOf('class Foo {}\nexport default Bar;\nexport default new Foo();')).toBeUndefined();
    expect(exportNameOf("class Foo {}\nexport { Foo } from './other';\nexport * as all from './other';")).toBeUndefined();
    expect(exportNameOf('class Foo {}\nexport type { Foo };\nexport { type Foo as Type };')).toBeUndefined();
    expect(exportNameOf("class Foo {}\nexport { Foo as 'foo-component' };")).toBeUndefined();
  });
});
