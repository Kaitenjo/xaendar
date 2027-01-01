import type { RouteProblem } from '../../types/route-problem.type';
import type { Route } from '../../types/route.type';
import { encodePath } from '../match/match.utils';

/**
 * A route of a level of the table, as the check reads it.
 */
type Entry = {
  readonly route: Route;
  readonly segments: readonly string[];
  readonly path: string;
};

/**
 * Finds the mistakes of a table of routes: the rules of `checkRoutes` of `@xaendar/router/testing`, which gives it the
 * table itself, and of the compiler extension, which gives it the table read from the code of a module.
 *
 * @param routes - The table.
 * @param nested - Whether the table may be nested in another one: a parameter its `redirectTo` names may then be given by
 *   the routes above it, so only the `**` of the path itself is looked for.
 * @returns The problems found, in the order of the table.
 */
export function findRouteProblems(routes: readonly Route[], nested: boolean): RouteProblem[] {
  const problems = new Array<RouteProblem>();
  checkLevel(routes, '', new Set(), nested, problems);
  return problems;
}

/**
 * Checks the routes of a level, then the ones nested in each.
 *
 * @param routes - The routes of the level.
 * @param prefix - The path of the routes they are nested in.
 * @param inherited - The parameters those routes give.
 * @param nested - Whether the table may be nested in another one, whose parameters are not known.
 * @param problems - The problems found, added to.
 */
function checkLevel(routes: readonly Route[], prefix: string, inherited: ReadonlySet<string>, nested: boolean, problems: RouteProblem[]): void {
  const before = new Array<Entry>();
  for (const route of routes) {
    const segments = route.path.split('/').filter(Boolean).map(segment => segment.charCodeAt(0) === 58 /* : */ ? segment : encodePath(segment));
    const path = `${prefix}/${segments.join('/')}`.replace(/\/+$/, '') || '/';
    const entry: Entry = { route, segments, path };
    const wildcard = segments.indexOf('**');
    if (wildcard !== -1 && wildcard < segments.length - 1) {
      problems.push({ kind: 'wildcard', path, route, message: `"${path}": the segments after "**" are never read, "**" takes the rest of the path` });
    }

    const unread = segments.map(segment => MISREAD.exec(segment)).find(Boolean);
    if (unread) {
      problems.push({ kind: 'parameter', path, route, message: `"${path}": "${unread.input}" is ${misreading(unread)}` });
    }

    // written as the router reads them, the segments misread take other paths: the route hides nothing, and nothing hides it
    const hidden = unread ? undefined : before.map(earlier => ({ earlier, how: hides(earlier, entry) })).find(({ how }) => how !== undefined);
    if (hidden) {
      const { earlier, how } = hidden;
      problems.push({
        kind: how!,
        path,
        route,
        by: earlier.route,
        message: how === 'duplicate'
          ? `"${path}": the same path as a route before it, which always matches first`
          : `"${path}": never reached, the route "${earlier.path}" before it matches every path it would`
      });
    }

    const params = new Set(inherited);
    for (const segment of segments) {
      if (segment.charCodeAt(0) === 58 /* : */) {
        // the name meant, without the marks of another router
        const name = MISREAD.exec(segment)?.[1] ?? segment.slice(1);
        if (params.has(name)) {
          problems.push({ kind: 'repeated', path, route, message: `"${path}": the parameter "${segment}" is named twice, router.params() gives the last one alone: give it another name` });
        }

        params.add(name);
      }
    }

    if (route.redirectTo !== undefined) {
      // the segments the router fills, read as it reads them
      for (const [, , name] of route.redirectTo.matchAll(/(^|\/)(?::([^/?#]+)|\*\*(?=[/?#]|$))/g)) {
        if (name === undefined ? wildcard === -1 : !nested && !params.has(name)) {
          problems.push({ kind: 'redirect', path, route, message: `"${path}": its redirectTo "${route.redirectTo}" reads ${name === undefined ? '"**"' : `":${name}"`}, which its path does not give` });
        }
      }
    }

    // the routes nested in a route out of reach are out of reach with it: told once
    if (!hidden && route.children) {
      checkLevel(route.children, path === '/' ? '' : path, params, nested, problems);
    }

    if (!unread) {
      before.push(entry);
    }
  }
}

/**
 * A segment written as other routers write an optional parameter (`:id?`), a checked one (`:id(\d+)`) or the rest of the
 * path (`:rest*`, `:rest+`, `*`, `*rest`), with the name of the parameter and the first mark after it.
 */
const MISREAD = /^(?::([^?*+()]*)([?*+()])|\*\w*$)/;

/**
 * Tells how the router reads a segment written for another one, and what to write instead.
 *
 * @param unread - The match of {@link MISREAD}.
 * @returns The end of the sentence starting with the segment.
 */
function misreading({ 0: start, 1: name, 2: mark, input }: RegExpExecArray): string {
  if (start.charCodeAt(0) === 42 /* * */) {
    return `read as the text "${input}": the rest of the path is "**"`;
  }

  // also `:rest(.*)` and `:rest(\w+)*`, the rest of the path written with an expression
  const instead = mark === '*' || mark === '+' || /\(\.[*+]\)|\)[*+]$/.test(input)
    ? 'the rest of the path is "**"'
    : mark === '?' ? `for an optional one write ":${name}" in a route nested in the one without it` : `write ":${name}" and check its value in a canMatch guard`;
  return `a parameter named "${input.slice(1)}": ${instead}`;
}

/**
 * Tells whether a route takes every path a route after it would match.
 *
 * @param earlier - The route before.
 * @param later - The route after.
 * @returns `duplicate` for the same path, `unreachable` when the first covers the second, else `undefined`.
 */
function hides(earlier: Entry, later: Entry): 'duplicate' | 'unreachable' | undefined {
  // a guard may refuse the path: the next routes are then tried
  if (earlier.route.canMatch) {
    return undefined;
  }

  const a = earlier.segments;
  const b = later.segments;
  let same = a.length === b.length;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '**') {
      // the rest of the path, whatever the second route and its nested routes read of it
      return same && b[i] === '**' ? 'duplicate' : 'unreachable';
    }

    const isParam = a[i].charCodeAt(0) === 58 /* : */;
    if (i >= b.length || b[i] === '**' || (isParam ? false : a[i] !== b[i])) {
      return undefined;
    }

    same &&= isParam === (b[i].charCodeAt(0) === 58 /* : */);
  }

  // the first takes the paths of its own length: the second is hidden unless its nested routes match longer ones
  if (a.length !== b.length || (later.route.children?.length && later.route.redirectTo === undefined)) {
    return undefined;
  }

  return same ? 'duplicate' : 'unreachable';
}
