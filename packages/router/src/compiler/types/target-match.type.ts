import type { RouteInfo } from './route-info.type';

/**
 * The route a target leads to.
 */
export type TargetMatch = {
  /**
   * The route, the innermost one.
   */
  readonly route: RouteInfo;
  /**
   * The segments of its path with the text of the target each one takes: every segment left for a `**`.
   */
  readonly segments: readonly MatchedSegment[];
};

/**
 * A segment of the path of a route, and the text of a target it takes.
 */
export type MatchedSegment = {
  /**
   * The segment of the route (`users`, `:id`, `**`).
   */
  readonly name: string;
  /**
   * The index in the text of the target of the first character it takes.
   */
  readonly start: number;
  /**
   * The index of the character after the last one it takes, `start` for a `**` with no segment left.
   */
  readonly end: number;
};
