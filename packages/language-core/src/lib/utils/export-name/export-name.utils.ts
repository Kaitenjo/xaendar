import { type ClassDeclaration, isExportAssignment, isExportDeclaration, isIdentifier, isNamedExports, type SourceFile, SyntaxKind } from 'typescript';

/**
 * Finds the name the module of a class exports it as: `export class`, `export default class`, `export default Name;`
 * or `export { Name as Other }` in the same file.
 *
 * @param sourceFile - The module declaring the class.
 * @param klass - The class.
 * @returns The exported name, `default` for the default export; `undefined` when the module does not export it.
 */
export function findExportName(sourceFile: SourceFile, klass: ClassDeclaration): string | undefined {
  const name = klass.name?.text;
  const modifiers = klass.modifiers;
  if (modifiers?.some(({ kind }) => kind === SyntaxKind.ExportKeyword)) {
    return modifiers.some(({ kind }) => kind === SyntaxKind.DefaultKeyword) ? 'default' : name;
  }

  for (let i = 0; i < sourceFile.statements.length; i++) {
    const statement = sourceFile.statements[i];
    if (isExportAssignment(statement) && !statement.isExportEquals && isIdentifier(statement.expression) && statement.expression.text === name) {
      return 'default';
    }

    // An export of another module (`from`), or of a type only, does not export the class
    const exported = isExportDeclaration(statement) && !statement.moduleSpecifier && !statement.isTypeOnly ? statement.exportClause : undefined;
    if (exported && isNamedExports(exported)) {
      const element = exported.elements.find(({ isTypeOnly, name: exportedName, propertyName }) => !isTypeOnly && isIdentifier(exportedName) && (propertyName ?? exportedName).text === name);
      if (element) {
        return element.name.text;
      }
    }
  }

  return undefined;
}
