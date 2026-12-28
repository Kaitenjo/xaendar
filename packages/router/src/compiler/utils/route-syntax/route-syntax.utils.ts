import type { Route } from '../../../types/route.type';
import { ROUTER_MODULE } from '../../constants/router-module.constant';
import type { SyntaxRoute, SyntaxTable } from '../../types/syntax-table.type';
import type { Expression, Node, ObjectProperties, SourceFile, Typescript } from '../../types/typescript.type';
import { findRegistration } from '../register/register.utils';
import { unwrap } from '../target/target.utils';

/**
 * The `canMatch` of a route whose guards the syntax does not tell, never called: a route with a guard hides no route after it.
 */
const GUARDED: Pick<Route, 'canMatch'> = { canMatch: [Boolean] };

/**
 * A route the syntax does not tell, among the ones nested in another: it only says that the other may match longer paths.
 */
const UNKNOWN_ROUTE: Route = { path: '', ...GUARDED };

/**
 * Reads the tables of routes a module writes with `defineRoutes` of the router, whatever name the module gives it, from their
 * syntax: a route whose path the syntax does not tell (computed, spread, imported) is left out, and what it does not tell of
 * another one is read so that no check finds a mistake that may not be one.
 *
 * @param file - The module, parsed with the parents of its nodes set.
 * @param typescript - TypeScript.
 * @returns The tables, in the order of the module: one a call nested in another writes is a part of the first.
 */
export function readSyntaxTables(file: SourceFile, typescript: Typescript): SyntaxTable[] {
  const isCallOf = createCallTest(file, typescript);
  const tables = new Array<SyntaxTable>();
  // The arrays of the calls nested in a table, read with it
  const nested = new Set<Node>();

  /**
   * Reads an array of routes: written as it is, or in a call of `defineRoutes`.
   */
  const readArray = (node: Expression): readonly Expression[] | undefined => {
    const value = unwrap(node, typescript);
    if (typescript.isArrayLiteralExpression(value)) {
      return value.elements;
    }

    if (isCallOf(value, 'defineRoutes') && value.arguments.length) {
      nested.add(value);
      return readArray(value.arguments[0]);
    }

    return undefined;
  };

  const readRoute = (node: Expression, nodes: Map<Route, SyntaxRoute>): Route | undefined => {
    const value = unwrap(node, typescript);
    const properties = typescript.isObjectLiteralExpression(value) ? readProperties(value.properties, typescript) : undefined;
    const path = properties?.values.get('path');
    const pathText = path && readString(path, typescript);
    if (pathText === undefined) {
      return undefined;
    }

    // ! are safe assertions: the path was read from them
    const { values, spread } = properties!;
    const redirectTo = values.get('redirectTo');
    const target = redirectTo && readString(redirectTo, typescript);
    const children = values.get('children');
    const elements = children && readArray(children);
    const route: Route = {
      path: pathText,
      ...(spread || values.has('canMatch')) && GUARDED,
      // A route may have others nested in it unless the syntax tells it has none
      ...target !== undefined
        ? { redirectTo: target }
        : { children: elements ? readLevel(elements, nodes) : spread || values.has('children') ? [UNKNOWN_ROUTE] : undefined }
    };
    nodes.set(route, { path: path!, redirectTo });
    return route;
  };

  const readLevel = (elements: readonly Expression[], nodes: Map<Route, SyntaxRoute>): Route[] => elements.map(element => readRoute(element, nodes) ?? UNKNOWN_ROUTE);

  const visit = (node: Node): void => {
    if (isCallOf(node, 'defineRoutes') && !nested.has(node)) {
      const elements = readArray(node);
      if (elements) {
        const nodes = new Map<Route, SyntaxRoute>();
        tables.push({ routes: readLevel(elements, nodes), nodes, root: isRoot(node) });
      }
    }

    typescript.forEachChild(node, visit);
  };

  /**
   * Tells whether the module says that no other table nests the one of a call.
   */
  const isRoot = (call: Node): boolean => {
    const { parent } = call;
    return isCallOf(parent, 'provideRouter')
      || (typescript.isVariableDeclaration(parent) && typescript.isIdentifier(parent.name) && parent.name.text === findRegistration(file, typescript)?.constant);
  };

  visit(file);
  return tables;
}

/**
 * Reads the name a module gives the functions of the router.
 *
 * @param file - The module.
 * @param typescript - TypeScript.
 * @returns What tells whether a node calls a function of the router, by the name the router exports it with.
 */
function createCallTest(file: SourceFile, typescript: Typescript): (node: Node, exported: string) => node is ReturnType<Typescript['factory']['createCallExpression']> {
  const names = new Map<string, string>();
  const namespaces = new Set<string>();
  for (const statement of file.statements) {
    if (!typescript.isImportDeclaration(statement) || !typescript.isStringLiteral(statement.moduleSpecifier) || statement.moduleSpecifier.text !== ROUTER_MODULE) {
      continue;
    }

    const bindings = statement.importClause?.namedBindings;
    if (bindings && typescript.isNamespaceImport(bindings)) {
      namespaces.add(bindings.name.text);
    } else if (bindings) {
      for (const { name, propertyName } of bindings.elements) {
        names.set(name.text, (propertyName ?? name).text);
      }
    }
  }

  return (node, exported): node is ReturnType<Typescript['factory']['createCallExpression']> => {
    if (!typescript.isCallExpression(node)) {
      return false;
    }

    const { expression } = node;
    return typescript.isIdentifier(expression)
      ? names.get(expression.text) === exported
      : typescript.isPropertyAccessExpression(expression) && typescript.isIdentifier(expression.expression) && namespaces.has(expression.expression.text) && expression.name.text === exported;
  };
}

/**
 * Reads the properties of a route.
 *
 * @param properties - The properties of its literal.
 * @param typescript - TypeScript.
 * @returns The value of each property the syntax tells, `undefined` for a method or a shorthand, and whether another one may be
 *   there: a spread or a computed name, which hides the ones written before it.
 */
function readProperties(properties: ObjectProperties, typescript: Typescript): { values: ReadonlyMap<string, Expression | undefined>, spread: boolean } {
  const values = new Map<string, Expression | undefined>();
  let spread = false;
  for (const property of properties) {
    const { name } = property;
    if (name && (typescript.isIdentifier(name) || typescript.isStringLiteral(name))) {
      values.set(name.text, typescript.isPropertyAssignment(property) ? property.initializer : undefined);
    } else {
      values.clear();
      spread = true;
    }
  }

  return { values, spread };
}

/**
 * Reads a string written as it is.
 *
 * @param node - The expression.
 * @param typescript - TypeScript.
 * @returns The string, `undefined` when the code computes it.
 */
function readString(node: Expression, typescript: Typescript): string | undefined {
  const value = unwrap(node, typescript);
  return typescript.isStringLiteralLike(value) ? value.text : undefined;
}
