import type { RouteRecord } from '../models/route-record/route-record.model';

/**
 * What a path matches: the records of the routes, from the outermost to the innermost, and the parameters of their
 * segments.
 */
export type RouteMatch = {
  /**
   * The records matched, from the outermost to the innermost.
   */
  readonly records: readonly RouteRecord[];
  /**
   * The parameters down to each record, decoded: the ones of its own segments and of the records above it, never of the
   * ones below, whose name may be the same (`accounts/:id` > `invoices/:id`). What the code of a route is given.
   */
  readonly levels: readonly Readonly<Record<string, string>>[];
  /**
   * The parameters of every segment, the ones of the innermost record: it wins for a name several routes declare.
   */
  readonly params: Readonly<Record<string, string>>;
};
