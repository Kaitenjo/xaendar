import type { RouteRecord } from '../../models/route-record/route-record.model';
import type { GuardResult, MaybeAsync, RedirectCommand } from '../../types/guard.type';
import type { RouteMatch } from '../../types/route-match.type';
import { andThen } from '../maybe-async/maybe-async.utils';

/**
 * A match of no route.
 */
export const NO_MATCH: RouteMatch = /* @__PURE__ */ Object.freeze({ records: Object.freeze([]), levels: Object.freeze([]), params: Object.freeze({}) });

/**
 * A target starting with a dot segment, `./` or `../`: relative to the path shown.
 */
export const DOT_SEGMENT = /^\.\.?(?:[/?#]|$)/;

/**
 * What the browser percent-encodes in the path of an URL: a space, a control, a character out of ASCII, `"`, `<`, `>`,
 * a backtick, `{`, `}`, and `^` and `|`, which a browser encodes and Node does not.
 */
const ENCODED_IN_PATH = /[^!-~]+|["<>`{}^|]/g;

/**
 * A character percent-encoded in a path, or a `%` encoding none.
 */
const PERCENT_ENCODED = /%(?:[\da-f]{2})?/gi;

/**
 * The characters a path holds as they are, which `encodeURIComponent` and other programs may encode all the same.
 */
const PLAIN_IN_PATH = /[\w.~!$&'()*+,;=:@[\]-]/;

/**
 * Writes a path, or a segment of one, in the one spelling the routes are compared in, the one the browser writes: `über
 * uns` as `%C3%BCber%20uns`, `%c3%bcber` as `%C3%BCber`, `%40me` as `@me`. The path of an URL goes through it too, so
 * that every valid spelling of it matches the same route, on the server as in the browser. What changes the meaning of a
 * path stays encoded: `%2F`, `%3F`, `%23`, `%25` (a `%` alone, which an URL may hold, is written so too), and a `:` or a
 * `*` starting a segment, a parameter or a wildcard in the path of a route. A path holding half a surrogate pair, which
 * no URL holds, is kept as it is.
 *
 * @param path - The path as an application writes it.
 * @returns The path as `router.path()` gives it.
 */
export function encodePath(path: string): string {
  try {
    return path.replace(ENCODED_IN_PATH, encodeURI).replace(PERCENT_ENCODED, spell);
  } catch {
    return path;
  }
}

/**
 * Writes a percent-encoded character as {@link encodePath} does.
 *
 * @param code - The character encoded (`%40`), or a `%` alone.
 * @param offset - Where it is in the path.
 * @param path - The path.
 * @returns The character itself when a path holds it as it is, else its code in capital letters.
 */
function spell(code: string, offset: number, path: string): string {
  if (code === '%') {
    return '%25';
  }

  const character = String.fromCharCode(parseInt(code.slice(1), 16));
  const starts = offset === 0 || path[offset - 1] === '/';
  return PLAIN_IN_PATH.test(character) && !(starts && /[:*]/.test(character)) ? character : code.toUpperCase();
}

/**
 * Writes the path of a page from the root of the application, with one `/` in front whatever the URL holds after the
 * base: a page opened at `https://app.com//evil.com/x`, which a route of any path matches, has the path
 * `/evil.com/x`. Kept, the slashes would make `router.url()`, or the URL a guard is given, another site for the `href`
 * or the `location.assign` it is written into. The routes ignore the empty segments anyway.
 *
 * @param rest - The path of the URL after the base.
 * @returns The path.
 */
export function fromRoot(rest: string): string {
  return `/${encodePath(rest.replace(/^\/+/, ''))}`;
}

/**
 * Reads the path of a page from the root of the application, whatever the valid spelling of its URL and of the base.
 *
 * @param base - The base of the application, with a slash at both ends.
 * @param pathname - The path of the URL.
 * @returns The path, as {@link fromRoot} writes it, `undefined` for an URL out of the base. The base without its last
 *   slash, `/app` for `/app/`, is the base.
 */
export function pathUnder(base: string, pathname: string): string | undefined {
  const root = encodePath(base);
  const path = encodePath(pathname);
  if (path.startsWith(root)) {
    return fromRoot(path.slice(root.length));
  }

  return `${path}/` === root ? '/' : undefined;
}

/**
 * A match ending on a redirect: the `redirectTo` of a route, its parameters put in, or what a `canMatch` guard answered.
 */
export class Redirection {
  /**
   * The target: a path, or what a guard answered.
   */
  public readonly target: string | RedirectCommand;
  /**
   * Whether it comes from a `redirectTo`, which keeps the query, the fragment and the data of the navigation.
   */
  public readonly static: boolean;
  /**
   * The status of the response redirecting, on the server: the one of the route or of the command, `undefined` for 302.
   */
  public readonly status: number | undefined;

  /**
   * Creates a redirect.
   *
   * @param target - The target.
   * @param isStatic - Whether it comes from a `redirectTo`.
   * @param status - The status of the response redirecting.
   */
  constructor(target: string | RedirectCommand, isStatic: boolean, status?: number) {
    this.target = target;
    this.static = isStatic;
    this.status = status;
  }
}

/**
 * Tells whether a route the path reaches matches: its `canMatch` guards, called with the parameters of each level
 * matched so far, its own last (see `RouteMatch.levels`).
 */
export type MatchVisitor = (record: RouteRecord, levels: RouteMatch['levels']) => MaybeAsync<GuardResult>;

/**
 * A walk of the routes for one path: the segments, then the records matched so far and the parameters down to each one.
 */
type Walk = {
  readonly segments: readonly string[];
  readonly chain: RouteRecord[];
  readonly levels: Record<string, string>[];
  /**
   * Tells whether the walk enters a route its segments match, the last of the chain, or the redirect it ends on: absent to
   * enter every one.
   *
   * @param record - The record of the route.
   * @param start - The index of its first segment.
   */
  readonly admit?: (record: RouteRecord, start: number) => MaybeAsync<boolean | Redirection>;
};

/**
 * Matches a path against the records of the routes: the first route, in the order of the table, whose segments match
 * the beginning of the path and whose nested routes match the rest, or which has no segment left to match. A route
 * with nested routes matches the end of the path alone too, its outlet then empty. Its guards are not called and a
 * redirect is not followed, the match then ending on its record: {@link matchGuarded} does both.
 *
 * @param records - The records of the routes.
 * @param path - The path, from the root of the application (`/users/42`), as {@link encodePath} writes it.
 * @returns The records matched and their parameters, none when no route matches.
 */
export function matchRoutes(records: readonly RouteRecord[], path: string): RouteMatch {
  // entering every route, the walk never answers with a promise nor a redirect
  return walkRoutes(records, { segments: segmentsOf(path), chain: [], levels: [] }) as RouteMatch;
}

/**
 * Matches a path against the records of the routes as {@link matchRoutes} does, calling the `canMatch` guards of each
 * route the path reaches: `false` makes the walk try the routes after it, a redirect ends it. A route redirecting
 * matches only the whole path, then ends the walk with its target.
 *
 * @param records - The records of the routes.
 * @param path - The path, from the root of the application.
 * @param visit - Calls the `canMatch` guards of a route, absent to call none.
 * @returns The match, or the redirect it ends on: at once while every guard answers at once, else a promise.
 */
export function matchGuarded(records: readonly RouteRecord[], path: string, visit?: MatchVisitor): MaybeAsync<RouteMatch | Redirection> {
  const walk: Walk = {
    segments: segmentsOf(path),
    chain: [],
    levels: [],
    admit: (record, start) => andThen(visit && record.canMatch.length ? visit(record, walk.levels) : true, answer => {
      if (typeof answer !== 'boolean') {
        return new Redirection(answer, false);
      }

      return answer && record.redirectTo !== undefined ? redirect(walk, record, start) : answer;
    })
  };
  return walkRoutes(records, walk);
}

/**
 * Splits a path into its segments.
 *
 * @param path - The path.
 * @returns The segments, the empty ones left out.
 */
function segmentsOf(path: string): readonly string[] {
  return path.split('/').filter(Boolean);
}

/**
 * Walks the records of the routes from the root of the table.
 *
 * @param records - The records.
 * @param walk - The walk, at its start.
 * @returns The match, or the redirect it ends on, or a promise of either.
 */
function walkRoutes(records: readonly RouteRecord[], walk: Walk): MaybeAsync<RouteMatch | Redirection> {
  return andThen(matchIn(walk, records, 0, 0), result => {
    if (result === false) {
      return NO_MATCH;
    }

    return result === true ? { records: walk.chain, levels: walk.levels, params: walk.levels.at(-1)! } : result;
  });
}

/**
 * Matches the segments from an index against a list of records, from one of them: the chain and the parameters of the
 * walk hold the first match once over.
 *
 * @param walk - The walk.
 * @param records - The records tried, in order.
 * @param start - The index of the first segment left.
 * @param from - The index of the first record tried.
 * @returns Whether a record matched, or the redirect the walk ends on, or a promise of either.
 */
function matchIn(walk: Walk, records: readonly RouteRecord[], start: number, from: number): MaybeAsync<boolean | Redirection> {
  const { segments } = walk;
  for (let i = from; i < records.length; i++) {
    const record = records[i];
    // over the ones of the routes above; no prototype: a parameter named as a member of `Object.prototype` is a value as
    // any other
    const found = Object.assign(Object.create(null), walk.levels.at(-1)) as Record<string, string>;
    const end = matchSegments(record.segments, segments, start, found);
    // a redirect and a route without nested routes take the whole path: their guards never run for a longer one
    if (end === -1 || ((record.redirectTo !== undefined || !record.children.length) && end !== segments.length)) {
      continue;
    }

    walk.chain.push(record);
    walk.levels.push(found);
    const result = andThen(walk.admit ? walk.admit(record, start) : true, answer => answer === true ? enter(walk, record, end) : answer);
    return andThen(result, matched => {
      if (matched !== false) {
        return matched;
      }

      walk.chain.pop();
      walk.levels.pop();
      return matchIn(walk, records, start, i + 1);
    });
  }

  return false;
}

/**
 * Matches the rest of the path against the routes nested in a record its guards let the walk enter.
 *
 * @param walk - The walk.
 * @param record - The record, the last of the chain.
 * @param end - The index of the first segment it leaves.
 * @returns Whether the record matches, or the redirect the walk ends on, or a promise of either.
 */
function enter(walk: Walk, record: RouteRecord, end: number): MaybeAsync<boolean | Redirection> {
  if (!record.children.length) {
    return true;
  }

  return andThen(matchIn(walk, record.children, end, 0), matched => matched === false ? end === walk.segments.length : matched);
}

/**
 * Makes the redirect of a route declaring `redirectTo`, the parameters matched put into its target.
 *
 * @param walk - The walk.
 * @param record - The record of the route, the last of the chain.
 * @param start - The index of its first segment.
 * @returns The redirect.
 */
function redirect(walk: Walk, record: RouteRecord, start: number): Redirection {
  const params = walk.levels.at(-1)!;
  // the rest of a `**` as the URL writes it, never decoded: an encoded slash stays one segment of the target
  const wildcard = record.segments.indexOf('**');
  const rest = wildcard === -1 ? '' : walk.segments.slice(start + wildcard).join('/');
  const target = record.redirectTo!.replace(/(^|\/)(?::([^/?#]+)|\*\*(?=[/?#]|$))/g, (_, slash: string, name: string | undefined) => slash + (name === undefined ? rest : encodeURIComponent(params[name] ?? '')));
  return new Redirection(target, true, record.route.status);
}

/**
 * Matches the segments of a route against the ones of the path from an index.
 *
 * @param routeSegments - The segments of the route.
 * @param segments - The segments of the path.
 * @param start - The index of the first segment left.
 * @param found - Receives the parameters of the route.
 * @returns The index of the first segment the route leaves, `-1` when it does not match.
 */
function matchSegments(routeSegments: readonly string[], segments: readonly string[], start: number, found: Record<string, string>): number {
  let index = start;
  for (let i = 0; i < routeSegments.length; i++) {
    const routeSegment = routeSegments[i];
    if (routeSegment === '**') {
      // every segment left, decoded, under the name of the segment
      found['**'] = segments.slice(index).map(decode).join('/');
      return segments.length;
    }

    if (index === segments.length) {
      return -1;
    }

    const segment = segments[index++];
    if (routeSegment.charCodeAt(0) === 58 /* : */) {
      found[routeSegment.slice(1)] = decode(segment);
    } else if (routeSegment !== segment) {
      return -1;
    }
  }

  return index;
}

/**
 * Decodes a segment of the path, keeping it as it is when it is not valid percent-encoding.
 *
 * @param segment - The segment.
 * @returns The decoded segment.
 */
export function decode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}
