import { compileRoutes, type RouteRecord } from '../models/route-record/route-record.model';
import type { Route } from '../types/route.type';
import type { RouteMatch } from '../types/route-match.type';
import { DOT_SEGMENT, fromRoot, matchGuarded, matchRoutes, Redirection } from '../utils/match/match.utils';

/**
 * A link {@link checkLinks} found leading to no page of a table of routes.
 */
export type DeadLink = {
  /**
   * What is wrong: no route matches the path (`unmatched`), only the `**` route of the root of the table does, the
   * page not found (`not-found`), or its redirects never end (`redirect`).
   */
  readonly kind: 'unmatched' | 'not-found' | 'redirect';
  /**
   * The target, as given.
   */
  readonly target: string;
  /**
   * The path looked for, from the root of the application: the one the redirects of the table lead to.
   */
  readonly path: string;
  /**
   * The problem, in a sentence.
   */
  readonly message: string;
};

/**
 * What {@link checkLinks} knows of the application beyond its table.
 */
export type CheckLinksOptions = {
  /**
   * The paths the server answers, as given to `withServerPaths()`: a target, or a redirect, leading to one of them has
   * its page.
   */
  readonly serverPaths?: readonly string[];
};

/**
 * How many redirects a target follows, as the router.
 */
const MAX_REDIRECTS = 10;

/**
 * Checks that the targets of the links of an application lead to a page of its table of routes: a path mistyped or
 * a page removed is a link that works, to nothing or to the page not found. The targets are the ones `navigate`, `href`
 * and `@@routerLink` take, from the root of the application; their query and their fragment are ignored, and what
 * names no page of its own is skipped: a target relative to the page shown (`?…`, `#…`, `./…`, `../…`) and an URL of
 * another site.
 *
 * The table is read as the router matches it, without calling a guard: a route with `canMatch` matches, and the
 * redirects of the table (`redirectTo`) are followed.
 *
 * @param routes - The table, as given to `provideRouter`.
 * @param targets - The targets of the links: the ones of a menu, of a sitemap, of the texts of the application.
 * @param options - The paths of the application left to the server.
 * @returns The targets leading to no page, in their order; empty when every link has its page.
 *
 * @example
 * ```ts
 * it('links only to pages that exist', () => {
 *   expect(checkLinks(routes, MENU.map(item => item.to))).toEqual([]);
 * });
 * ```
 */
export function checkLinks(routes: readonly Route[], targets: readonly string[], { serverPaths = [] }: CheckLinksOptions = {}): DeadLink[] {
  const records = compileRoutes(routes);
  const served = compileRoutes(serverPaths.map(path => ({ path })));
  const dead = new Array<DeadLink>();
  for (const target of targets) {
    const first = target.charCodeAt(0);
    // of the page shown, as the router reads them: `./…` and `../…`, never a path whose first segment starts with a dot
    if (first === 63 /* ? */ || first === 35 /* # */ || DOT_SEGMENT.test(target) || /^[a-z][a-z\d+.-]*:/i.test(target)) {
      continue;
    }

    const found = follow(records, served, pathOf(target, '/'));
    if (found.kind) {
      dead.push({ kind: found.kind, target, path: found.path, message: `"${target}": ${MESSAGES[found.kind](found.path)}` });
    }
  }

  return dead;
}

/**
 * What tells each problem, given the path looked for.
 */
const MESSAGES: Readonly<Record<DeadLink['kind'], (path: string) => string>> = {
  'unmatched': path => `no route matches "${path}"`,
  'not-found': path => `only the "**" route matches "${path}", the page not found`,
  'redirect': path => `its redirects never end, the last one to "${path}"`
};

/**
 * Reads the path of a target, resolved against the path a redirect starts from.
 *
 * @param target - The target.
 * @param from - The path it is resolved against.
 * @returns The path, from the root of the application.
 */
function pathOf(target: string, from: string): string {
  // as the router resolves it: the leading slashes dropped, so that the first segment is never read as a host
  const first = target.charCodeAt(0);
  return fromRoot(new URL(first === 47 /* / */ || first === 92 /* \ */ ? `/${target.replace(/^[/\\]+/, '')}` : target, `http://localhost${from}`).pathname);
}

/**
 * Matches a path, following the redirects of the table.
 *
 * @param records - The records of the table.
 * @param served - The records of the paths left to the server, which the table is not asked about, as by the router.
 * @param path - The path.
 * @returns The path the redirects lead to, and what is wrong with it, if anything.
 */
function follow(records: readonly RouteRecord[], served: readonly RouteRecord[], path: string): { readonly path: string, readonly kind?: DeadLink['kind'] } {
  for (let hops = 0; hops <= MAX_REDIRECTS; hops++) {
    if (matchRoutes(served, path).records.length) {
      return { path };
    }

    // without a visitor the walk answers at once
    const match = matchGuarded(records, path) as RouteMatch | Redirection;
    if (!(match instanceof Redirection)) {
      const [only] = match.records;
      if (!only) {
        return { path, kind: 'unmatched' };
      }

      return match.records.length === 1 && only.segments.length === 1 && only.segments[0] === '**' ? { path, kind: 'not-found' } : { path };
    }

    // a `redirectTo`: the only redirect a walk without guards ends on
    // from the root of the application, but for a target starting with a dot segment: as the router resolves it
    const target = match.target as string;
    path = pathOf(target, DOT_SEGMENT.test(target) ? path : '/');
  }

  return { path, kind: 'redirect' };
}
