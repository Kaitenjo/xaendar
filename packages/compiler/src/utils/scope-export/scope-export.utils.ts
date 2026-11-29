import { type Expression, type ImportDeclaration, type ObjectLiteralExpression, type PropertyName, type SourceFile, type Statement, SyntaxKind, type VariableDeclaration, isCallExpression, isIdentifier, isImportDeclaration, isNamedImports, isObjectLiteralExpression, isPropertyAssignment, isShorthandPropertyAssignment, isStringLiteral, isStringLiteralLike, isVariableStatement } from 'typescript';
import type { DeclarationFinder } from '../../types/declaration-finder.type';
import type { ScopeDeclaration } from '../../types/scope-declaration.type';
import type { ScopeEntry } from '../../types/scope-entry.type';
import { DEFAULT_COMPILER_OPTIONS, getCoreImport, resolveModuleExport } from '../resolve-declaration/resolve-declaration.utils';

/**
 * Finds the module-level variables of a file, the exported ones for an export.
 */
const SCOPE_VARIABLE_FINDER: DeclarationFinder<VariableDeclaration> = {
  local: (statement, localName) => findVariable(statement, localName),
  exported: (statement, exportedName) => isVariableStatement(statement) && statement.modifiers?.some(modifier => modifier.kind === SyntaxKind.ExportKeyword) ? findVariable(statement, exportedName) : undefined
};

/**
 * Reads the scope a module exports, `export const legacy = createScope('legacy', { elements, directives })`
 * (`createScope` of `@xaendar/core`, imported under any name), so that the templates importing it use its components
 * and its directives (`<legacy:acme-button>`): its name, and the import of the class of each of them, which the cache
 * of the compilation resolves like the `@import`s of a template. The call must be written statically, as the compiler
 * reads it without running it: the name a string, the elements and the directives object literals whose keys are
 * names or strings and whose values are classes the module imports or declares.
 *
 * @param modulePath - Absolute path of the module, with forward slashes.
 * @param exportName - The name the module exports the scope with.
 * @param compilerOptions - Project compiler options, driving how the re-exports are resolved.
 * @returns The scope, `undefined` when the export is not a scope.
 * @throws When the call of `createScope` is not written statically.
 */
export function readScopeExport(modulePath: string, exportName: string, compilerOptions = DEFAULT_COMPILER_OPTIONS): ScopeDeclaration | undefined {
  const variable = resolveModuleExport(modulePath, exportName, SCOPE_VARIABLE_FINDER, { compilerOptions, dependencies: new Set(), visitedClasses: new Set() });
  const initializer = variable?.declaration.initializer;
  if (!initializer || !isCallExpression(initializer) || !isIdentifier(initializer.expression) || getCoreImport(initializer.expression, variable.sourceFile) !== 'createScope') {
    return undefined;
  }

  const { sourceFile } = variable;
  const [nameArgument, options] = initializer.arguments;
  if (!nameArgument || !isStringLiteralLike(nameArgument)) {
    throw new Error(`The scope ${exportName} of ${modulePath} must be named by a string, createScope('legacy', { … }): the templates write the name before the tags`);
  }

  const name = nameArgument.text;
  if (options && !isObjectLiteralExpression(options)) {
    throw new Error(`The scope "${name}" of ${modulePath} must declare its elements and its directives in an object literal, createScope('${name}', { elements: { … }, directives: { … } }): the compiler reads them without running the code`);
  }

  return {
    name,
    elements: readEntries(options, 'elements', name, sourceFile),
    directives: readEntries(options, 'directives', name, sourceFile)
  };
}

/**
 * Reads the components or the directives of the options of a scope.
 *
 * @param options - The options of the scope, if any.
 * @param member - The member holding them.
 * @param name - The name of the scope.
 * @param sourceFile - The module of the scope.
 * @returns The entries, in order.
 * @throws When the member, or one of its entries, is not written statically.
 */
function readEntries(options: ObjectLiteralExpression | undefined, member: 'elements' | 'directives', name: string, sourceFile: SourceFile): ScopeEntry[] {
  const entries = new Array<ScopeEntry>();
  const property = options?.properties.find(option => option.name !== undefined && propertyName(option.name) === member);
  if (!property) {
    return entries;
  }

  const initializer = isPropertyAssignment(property) ? property.initializer : undefined;
  if (!initializer || !isObjectLiteralExpression(initializer)) {
    throw new Error(`The ${member} of the scope "${name}" of ${sourceFile.fileName} must be an object literal: the compiler reads them without running the code`);
  }

  for (let i = 0; i < initializer.properties.length; i++) {
    const entry = initializer.properties[i];
    const key = isPropertyAssignment(entry) || isShorthandPropertyAssignment(entry) ? propertyName(entry.name) : undefined;
    const value = isPropertyAssignment(entry) ? entry.initializer : isShorthandPropertyAssignment(entry) ? entry.name : undefined;
    if (key === undefined || !value || !isIdentifier(value)) {
      throw new Error(`The ${member} of the scope "${name}" of ${sourceFile.fileName} must be written as 'name': Class, the class imported or declared by the module: the compiler reads them without running the code`);
    }

    entries.push(toEntry(key, value.text, sourceFile));
  }

  return entries;
}

/**
 * Describes where the class of an entry of a scope comes from: the import declaring its name in the module of the
 * scope, or the module itself.
 *
 * @param key - The name of the component or of the directive in the scope.
 * @param local - The name of the class in the module.
 * @param sourceFile - The module of the scope.
 * @returns The entry.
 */
function toEntry(key: string, local: string, sourceFile: SourceFile): ScopeEntry {
  const { fileName } = sourceFile;
  const baseDir = fileName.slice(0, Math.max(fileName.lastIndexOf('/'), fileName.lastIndexOf('\\')));
  for (let i = 0; i < sourceFile.statements.length; i++) {
    const statement = sourceFile.statements[i];
    if (isImportDeclaration(statement) && isStringLiteral(statement.moduleSpecifier)) {
      const imported = importedName(statement.importClause, local);
      if (imported) {
        return { key, imported, local, path: statement.moduleSpecifier.text, baseDir };
      }
    }
  }

  return { key, imported: local, local, path: fileName, baseDir };
}

/**
 * Returns the name a module exports a class with, when an import clause imports it under a local name.
 *
 * @param importClause - The import clause.
 * @param local - The local name.
 * @returns The exported name, `default` for a default import, `undefined` when the clause does not import it.
 */
function importedName(importClause: ImportDeclaration['importClause'], local: string): string | undefined {
  if (importClause?.name?.text === local) {
    return 'default';
  }

  const bindings = importClause?.namedBindings;
  const element = bindings && isNamedImports(bindings) ? bindings.elements.find(({ name }) => name.text === local) : undefined;
  return element && (element.propertyName ?? element.name).text;
}

/**
 * Returns the text of the name of a property written as a name or a string.
 *
 * @param name - The name of the property.
 * @returns The text, `undefined` for a computed name.
 */
function propertyName(name: Expression | PropertyName): string | undefined {
  return isIdentifier(name) || isStringLiteralLike(name) ? name.text : undefined;
}

/**
 * Finds the variable a statement declares with a name.
 *
 * @param statement - A top-level statement.
 * @param name - The name of the variable.
 * @returns The declaration, `undefined` when the statement declares none with the name.
 */
function findVariable(statement: Statement, name: string): VariableDeclaration | undefined {
  return isVariableStatement(statement) ? statement.declarationList.declarations.find(declaration => isIdentifier(declaration.name) && declaration.name.text === name) : undefined;
}
