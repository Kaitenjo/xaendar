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
   * The parameters of the segments, decoded: the innermost route wins for a name several routes declare.
   */
  readonly params: Readonly<Record<string, string>>;
};
