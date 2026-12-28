import type { Route } from '../../types/route.type';
import type { Node } from './typescript.type';

/**
 * A table of routes read from the code of a module (`defineRoutes([…])`): what the syntax tells, the rest replaced by routes
 * that hide no other and are hidden by none.
 */
export type SyntaxTable = {
  /**
   * The routes.
   */
  readonly routes: readonly Route[];
  /**
   * Where the routes the syntax tells are written.
   */
  readonly nodes: ReadonlyMap<Route, SyntaxRoute>;
  /**
   * Whether the module tells that no other table nests this one: it registers the table, or gives it to `provideRouter`.
   */
  readonly root: boolean;
};

/**
 * Where a route is written.
 */
export type SyntaxRoute = {
  /**
   * The value of its `path`.
   */
  readonly path: Node;
  /**
   * The value of its `redirectTo`, `undefined` for none.
   */
  readonly redirectTo: Node | undefined;
};
