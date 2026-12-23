import type { ExtensionDefinition } from '@xaendar/compiler/extension';
import type { Type } from './typescript.type';

/**
 * A route of the table an application registers, as the types of the table tell it.
 */
export type RouteInfo = {
  /**
   * The segments of its path from the root of the table, the paths of the routes it is nested in included.
   */
  readonly segments: readonly string[];
  /**
   * The same, as a path (`/users/:id`), `/` for the root.
   */
  readonly pattern: string;
  /**
   * Whether its path, or the one of a route it is nested in, is computed: what it matches is not known.
   */
  readonly computed: boolean;
  /**
   * Whether it redirects to another path.
   */
  readonly redirects: boolean;
  /**
   * The path it redirects to, `undefined` when it does not or when the path is computed.
   */
  readonly redirectTo: string | undefined;
  /**
   * The type of the route, holding what it shows (see `describeRoute`).
   */
  readonly type: Type;
  /**
   * Where its `path` is written, `undefined` when the types do not tell.
   */
  readonly declaration: ExtensionDefinition | undefined;
};
