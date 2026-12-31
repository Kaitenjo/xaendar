/**
 * The functions giving the values of the `:name` segments of the patterns of a route table, by pattern written from the
 * root of the application (`'/users/:id'`): each one gives the parameters of every page of its pattern to prerender.
 */
export type PrerenderParams = Readonly<Record<string, () => Iterable<Readonly<Record<string, string>>> | Promise<Iterable<Readonly<Record<string, string>>>>>>;

/**
 * The paths of the pages of a route table, and the patterns left out.
 */
export type PrerenderPaths = {
  /**
   * The paths, from the root of the application, each one once, in the order of the table.
   */
  readonly paths: readonly string[];
  /**
   * The patterns with `:name` segments that `prerenderParams` gives no function for, whose pages are left out.
   */
  readonly skipped: readonly string[];
  /**
   * The paths holding a `**` route of their own (`''` for the root, `/en` for a `**` nested in `:lang`), filled as the
   * paths are: `xd prerender` writes the page of a path none of their routes matches as the `404.html` of each, which
   * static hosts serve for the paths below it.
   */
  readonly notFound: readonly string[];
};

/**
 * A route of the table, as `@xaendar/router` declares it: read structurally, since the CLI never imports the router.
 */
type TableRoute = {
  readonly path?: unknown,
  readonly component?: unknown,
  readonly load?: unknown,
  readonly redirectTo?: unknown,
  readonly children?: unknown,
  readonly prerender?: unknown
};

/**
 * Gives the paths of the pages of a route table of `@xaendar/router` to prerender: the path of every route with a page (a
 * route with nested routes matches alone too, a redirect gives the page redirecting, see {@link holdsPage}), the ones
 * holding `:name` segments filled with each parameters `prerenderParams` gives for their pattern (encoded), never the
 * ones holding `**` nor the routes nested in them; and the paths of the routes holding a `**` route of their own, filled
 * the same way.
 *
 * @param routes - The route table.
 * @param params - The functions giving the parameters of the patterns.
 * @returns The paths, the patterns left out and the paths holding a `**` route.
 * @throws When the parameters given for a pattern lack one of its segments.
 */
export async function findPrerenderPaths(routes: readonly unknown[], params: PrerenderParams): Promise<PrerenderPaths> {
  const paths = new Set<string>();
  const skipped = new Set<string>();
  const notFound = new Set<string>();
  const patterns: string[][] = [];
  const notFoundPatterns: string[][] = [];
  collectPatterns(routes, [], patterns, notFoundPatterns);
  // Groups alone at the root: its page still replaces the index.html of the build, which would show nothing without it
  if (routes.some(isAtRoot) && !declaresRootPage(routes)) {
    patterns.unshift([]);
  }

  // Each pattern is filled once: a route holding a `**` route is often a page too
  const filled = new Map<string, Promise<string[]>>();
  const fillOnce = (segments: readonly string[]): Promise<string[]> => {
    const pattern = `/${segments.join('/')}`;
    let filling = filled.get(pattern);
    if (!filling) {
      filling = fillPattern(segments, params, skipped);
      filled.set(pattern, filling);
    }
    return filling;
  };
  for (const segments of patterns) {
    for (const path of await fillOnce(segments)) {
      paths.add(path);
    }
  }

  for (const segments of notFoundPatterns) {
    for (const path of segments.length ? await fillOnce(segments) : ['']) {
      notFound.add(path);
    }
  }

  return { paths: [...paths], skipped: [...skipped], notFound: [...notFound] };
}

/**
 * Fills the `:name` segments of a pattern with each parameters `prerenderParams` gives for it.
 *
 * @param segments - The segments of the pattern.
 * @param params - The functions giving the parameters of the patterns.
 * @param skipped - The patterns left out, which a pattern without function joins.
 * @returns The paths of the pattern, encoded; none when it is left out.
 */
async function fillPattern(segments: readonly string[], params: PrerenderParams, skipped: Set<string>): Promise<string[]> {
  const pattern = `/${segments.join('/')}`;
  if (!segments.some(segment => segment.startsWith(':'))) {
    return [pattern];
  }

  if (!Object.hasOwn(params, pattern)) {
    skipped.add(pattern);
    return [];
  }

  const paths: string[] = [];
  for (const values of await params[pattern]()) {
    paths.push(`/${segments.map(segment => segment.startsWith(':') ? fill(pattern, segment.slice(1), values) : segment).join('/')}`);
  }
  return paths;
}

/**
 * Collects the segments of the path of each route of a table with a page, from the root, in the order of the table, and the
 * ones of the routes holding a `**` route of their own (`path: '**'`), each once.
 *
 * @param routes - The routes.
 * @param prefix - The segments of the routes holding them.
 * @param patterns - The segments collected.
 * @param notFound - The segments of the routes holding a `**` route collected.
 */
function collectPatterns(routes: readonly unknown[], prefix: readonly string[], patterns: string[][], notFound: string[][]): void {
  for (const route of routes) {
    const { path, children, prerender } = (route ?? {}) as TableRoute;
    // A route asking to be left out goes with the routes nested in it
    if (typeof path !== 'string' || prerender === false) {
      continue;
    }

    if (path === '**' && !notFound.some(other => other.join('/') === prefix.join('/'))) {
      notFound.push([...prefix]);
    }

    const segments = [...prefix, ...path.split('/').filter(Boolean)];
    if (segments.includes('**')) {
      continue;
    }

    if (holdsPage(route as TableRoute)) {
      patterns.push(segments);
    }

    if (Array.isArray(children)) {
      collectPatterns(children, segments, patterns, notFound);
    }
  }
}

/**
 * Tells whether the path of a route shows a page of its own. A group, which only holds nested routes (to share a prefix, a
 * guard or what it provides), leaves the outlet empty there: the page of its path is the one of a nested route with the
 * path `''`, if any.
 *
 * @param route - The route.
 * @returns `false` for a group.
 */
function holdsPage({ component, load, redirectTo, children }: TableRoute): boolean {
  return !Array.isArray(children) || !!(component ?? load ?? redirectTo);
}

/**
 * Tells whether a route is at the root of the ones holding it, with the path `''`.
 *
 * @param route - The route.
 * @returns `true` for a route without segments.
 */
function isAtRoot(route: unknown): route is TableRoute {
  const path = (route as TableRoute | undefined)?.path;
  return typeof path === 'string' && !path.split('/').some(Boolean);
}

/**
 * Tells whether a route of a table, or one nested in its groups, is the page of the root, asking to be left out or not.
 *
 * @param routes - The routes.
 * @returns `false` when only groups are at the root.
 */
function declaresRootPage(routes: readonly unknown[]): boolean {
  return routes.some(route => isAtRoot(route) && (route.prerender === false || holdsPage(route) || declaresRootPage(route.children as readonly unknown[])));
}

/**
 * Gives the value of a `:name` segment, encoded.
 *
 * @param pattern - The pattern, named by the error.
 * @param name - The name of the segment.
 * @param values - The parameters of the page.
 * @returns The value.
 * @throws When the parameters lack it.
 */
function fill(pattern: string, name: string, values: Readonly<Record<string, string>>): string {
  if (typeof values[name] !== 'string') {
    throw new Error(`prerenderParams['${pattern}'] gives parameters without ${name}: give the string of each :name segment of the pattern`);
  }

  return encodeURIComponent(values[name]);
}
