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
};

/**
 * A route of the table, as `@xaendar/router` declares it: read structurally, since the CLI never imports the router.
 */
type TableRoute = { readonly path?: unknown, readonly children?: unknown };

/**
 * Gives the paths of the pages of a route table of `@xaendar/router` to prerender: the path of every route (a route with
 * nested routes matches alone too, a redirect gives the page redirecting), the ones holding `:name` segments filled with
 * each parameters `prerenderParams` gives for their pattern (encoded), never the ones holding `**` nor the routes
 * nested in them.
 *
 * @param routes - The route table.
 * @param params - The functions giving the parameters of the patterns.
 * @returns The paths and the patterns left out.
 * @throws When the parameters given for a pattern lack one of its segments.
 */
export async function findPrerenderPaths(routes: readonly unknown[], params: PrerenderParams): Promise<PrerenderPaths> {
  const paths = new Set<string>();
  const skipped = new Set<string>();
  const patterns: string[][] = [];
  collectPatterns(routes, [], patterns);
  for (const segments of patterns) {
    const pattern = `/${segments.join('/')}`;
    if (!segments.some(segment => segment.startsWith(':'))) {
      paths.add(pattern);
    } else if (!Object.hasOwn(params, pattern)) {
      skipped.add(pattern);
    } else {
      for (const values of await params[pattern]()) {
        paths.add(`/${segments.map(segment => segment.startsWith(':') ? fill(pattern, segment.slice(1), values) : segment).join('/')}`);
      }
    }
  }

  return { paths: [...paths], skipped: [...skipped] };
}

/**
 * Tells whether a route table answers the paths no route matches with a page of its own: a `**` route of the first
 * level, which `xd prerender` writes as `404.html`.
 *
 * @param routes - The route table.
 * @returns Whether it has one.
 */
export function hasNotFoundRoute(routes: readonly unknown[]): boolean {
  return routes.some(route => typeof (route as TableRoute | null)?.path === 'string' && (route as TableRoute).path === '**');
}

/**
 * Collects the segments of the path of each route of a table, from the root, in the order of the table.
 *
 * @param routes - The routes.
 * @param prefix - The segments of the routes holding them.
 * @param patterns - The segments collected.
 */
function collectPatterns(routes: readonly unknown[], prefix: readonly string[], patterns: string[][]): void {
  for (const route of routes) {
    const { path, children } = (route ?? {}) as TableRoute;
    if (typeof path !== 'string') {
      continue;
    }

    const segments = [...prefix, ...path.split('/').filter(Boolean)];
    if (segments.includes('**')) {
      continue;
    }

    patterns.push(segments);
    if (Array.isArray(children)) {
      collectPatterns(children, segments, patterns);
    }
  }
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
