import type { ExtensionDefinition, ExtensionProject } from '@xaendar/compiler/extension';
import { compileRoutes } from '../../../models/route-record/route-record.model';
import type { Route } from '../../../types/route.type';
import type { RouteInfo } from '../../types/route-info.type';
import type { RouteTable } from '../../types/route-table.type';
import type { Program, Type, TypeChecker, Typescript } from '../../types/typescript.type';
import { findRegistration } from '../register/register.utils';

/**
 * The table each program registers: the program is another one once a file of the project changes.
 */
const TABLES = new WeakMap<Program, RouteTable | undefined>();

/**
 * Reads the table of routes the application registers for the types of the router (`Register`), from those types: whatever the
 * code writes it with (`defineRoutes`, `as const`, a spread, a table imported from another file), as long as the types keep
 * its paths.
 *
 * @param project - The project of a template.
 * @returns The table, `undefined` when the types of the router check no target: none is registered, or a path is computed at
 *   its root.
 */
export function readRouteTable({ program, checker, typescript }: ExtensionProject): RouteTable | undefined {
  if (!TABLES.has(program)) {
    const routes = findRegisteredType(program, checker, typescript);
    TABLES.set(program, routes && createTable(routes, checker, typescript));
  }

  return TABLES.get(program);
}

/**
 * Finds the type of the table an application registers.
 *
 * @param program - The program of the project.
 * @param checker - Its checker.
 * @param typescript - TypeScript.
 * @returns The type of `Register['routes']`, `undefined` when no file completes `Register`.
 */
function findRegisteredType(program: Program, checker: TypeChecker, typescript: Typescript): Type | undefined {
  for (const file of program.getSourceFiles()) {
    const registration = findRegistration(file, typescript);
    if (registration) {
      // ! are safe assertions: the name of a declaration has a symbol, and this one declares `routes`
      return checker.getTypeOfSymbol(checker.getDeclaredTypeOfSymbol(checker.getSymbolAtLocation(registration.name)!).getProperty('routes')!);
    }
  }

  return undefined;
}

/**
 * Reads the routes of a table.
 *
 * @param routes - The type of the table.
 * @param checker - The checker of the program.
 * @param typescript - TypeScript.
 * @returns The table, `undefined` when a path is computed at its root.
 */
function createTable(routes: Type, checker: TypeChecker, typescript: Typescript): RouteTable | undefined {
  const infos = new Map<Route, RouteInfo>();

  const readLevel = (type: Type, parent?: RouteInfo): Route[] => {
    const level = new Array<Route>();
    for (const entry of readElements(type, checker, typescript)) {
      const path = entry.getProperty('path');
      if (!path) {
        continue;
      }

      for (const pathType of membersOf(checker.getTypeOfSymbol(path))) {
        const written = pathType.isStringLiteral() ? pathType.value : undefined;
        const segments = [...parent?.segments ?? [], ...written === undefined ? ['**'] : written.split('/').filter(Boolean)];
        const redirect = readProperty(entry, 'redirectTo', checker, typescript);
        const info: RouteInfo = {
          segments,
          pattern: `/${segments.join('/')}`,
          computed: written === undefined || !!parent?.computed,
          redirects: !!redirect,
          redirectTo: redirect?.isStringLiteral() ? redirect.value : undefined,
          type: entry,
          declaration: findDeclaration(path.declarations, typescript)
        };
        const route: { path: string, children?: Route[] } = { path: written ?? '**' };
        infos.set(route, info);
        const children = readProperty(entry, 'children', checker, typescript);
        // What a computed path holds is unknown, as for the types: it takes the rest of any path
        if (children && written !== undefined) {
          route.children = readLevel(children, info);
        }

        level.push(route);
      }
    }

    return level;
  };

  const level = readLevel(routes);
  return level.some(route => infos.get(route)!.computed) ? undefined : { records: compileRoutes(level), infos };
}

/**
 * Lists the types of the elements of a table: each one of a tuple in its order, the ones of the union of an array.
 *
 * @param type - The type of the table.
 * @param checker - The checker of the program.
 * @param typescript - TypeScript.
 * @returns The types, none for a type that is no array.
 */
function readElements(type: Type, checker: TypeChecker, typescript: Typescript): Type[] {
  return membersOf(type).flatMap(member => {
    if (checker.isTupleType(member)) {
      return checker.getTypeArguments(member as Parameters<TypeChecker['getTypeArguments']>[0]).flatMap(membersOf);
    }

    // The type of a table whose file has an error is `any`, which has no elements
    const element = checker.getIndexTypeOfType(member, typescript.IndexKind.Number);
    return element ? membersOf(element) : [];
  });
}

/**
 * Lists the members of a union.
 *
 * @param type - The type.
 * @returns Its members, the type itself when it is no union.
 */
function membersOf(type: Type): readonly Type[] {
  return type.isUnion() ? type.types : [type];
}

/**
 * Reads the type of a property of a route.
 *
 * @param route - The type of the route.
 * @param name - The name of the property.
 * @param checker - The checker of the program.
 * @param typescript - TypeScript.
 * @returns The type, `undefined` when the route does not give the property, or gives it `undefined`.
 */
function readProperty(route: Type, name: string, checker: TypeChecker, typescript: Typescript): Type | undefined {
  const property = route.getProperty(name);
  const type = property && checker.getNonNullableType(checker.getTypeOfSymbol(property));
  return type && !(type.flags & typescript.TypeFlags.Never) ? type : undefined;
}

/**
 * Finds where the path of a route is written.
 *
 * @param declarations - The declarations of the property, which TypeScript keeps through a spread and an `as const`.
 * @param typescript - TypeScript.
 * @returns The value of the property, `undefined` when nothing declares it.
 */
function findDeclaration(declarations: readonly Parameters<Typescript['getNameOfDeclaration']>[0][] | undefined, typescript: Typescript): ExtensionDefinition | undefined {
  const declaration = declarations?.[0];
  if (!declaration) {
    return undefined;
  }

  const node = typescript.isPropertyAssignment(declaration) ? declaration.initializer : declaration;
  const file = node.getSourceFile();
  return { fileName: file.fileName, span: { start: node.getStart(file), end: node.getEnd() } };
}

/**
 * Tells what a route shows: the name of the class of its element, given or loaded.
 *
 * @param route - The route.
 * @param project - The project the table was read from.
 * @returns The name, `undefined` for a route showing nothing, or whose types do not name the class.
 */
export function findShownClass({ type }: RouteInfo, { checker, typescript }: ExtensionProject): string | undefined {
  let shown = readProperty(type, 'component', checker, typescript);
  if (!shown) {
    const load = readProperty(type, 'load', checker, typescript)?.getCallSignatures()[0];
    shown = load && checker.getAwaitedType(load.getReturnType());
  }

  const symbol = shown?.getSymbol();
  return symbol && symbol.flags & typescript.SymbolFlags.Class ? symbol.name : undefined;
}

/**
 * Tells whether a route takes any path: parameters only, ending with `**` (`**`, `:lang/**`), as the types of the router
 * leave it out of the routes a target must match.
 *
 * @param route - The route.
 * @returns `true` for the page not found.
 */
export function isCatchAll({ segments }: RouteInfo): boolean {
  return segments.at(-1) === '**' && segments.every((segment, index) => index === segments.length - 1 || segment.startsWith(':'));
}

/**
 * Lists the routes a target may name: neither a redirect, nor the page not found, nor a route whose path is computed. A path
 * several routes have is listed once, as the last of them: the page of a layout rather than the layout.
 *
 * @param table - The table.
 * @returns The routes, in the order of the table, each one before the ones nested in it.
 */
export function listTargetRoutes({ infos }: RouteTable): RouteInfo[] {
  const byPattern = new Map<string, RouteInfo>();
  for (const info of infos.values()) {
    if (!info.computed && !info.redirects && !isCatchAll(info)) {
      byPattern.set(info.pattern, info);
    }
  }

  return [...byPattern.values()];
}
