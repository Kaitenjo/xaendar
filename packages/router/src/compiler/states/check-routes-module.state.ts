import type { ExtensionModule, ExtensionModuleCheckContext } from '@xaendar/compiler/extension';
import { findRouteProblems } from '../../utils/check-routes/check-routes.utils';
import { readSyntaxTables } from '../utils/route-syntax/route-syntax.utils';

/**
 * Warns about the mistakes of the tables of routes a module writes with `defineRoutes`, the ones `checkRoutes` of
 * `@xaendar/router/testing` finds: a route never reached, a `**` followed by other segments, a `redirectTo` naming a
 * parameter its path does not give, a `:id?` or a `*` of another router. Only what the syntax of the module tells is checked.
 *
 * @param module - The module.
 * @param context - What reads the module, and reports a problem.
 */
export function checkRoutesModule({ code }: ExtensionModule, context: ExtensionModuleCheckContext): void {
  // Most of the modules importing the router write no table: they are not parsed
  if (!code.includes('defineRoutes')) {
    return;
  }

  const { sourceFile, typescript, report } = context;
  for (const { routes, nodes, root } of readSyntaxTables(sourceFile, typescript)) {
    for (const { kind, route, message } of findRouteProblems(routes, !root)) {
      const { path, redirectTo } = nodes.get(route) ?? {};
      if (path) {
        const node = kind === 'redirect' ? redirectTo! : path;
        report({ message, severity: 'warning', span: { start: node.getStart(sourceFile), end: node.getEnd() } });
      }
    }
  }
}
