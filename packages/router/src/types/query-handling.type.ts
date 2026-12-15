/**
 * How the query of a navigation is made from the current one:
 * - `replace`: only the query of the target and of the `query` option, the current one dropped;
 * - `merge`: the current query, whose parameters the target and the `query` option give are replaced, `null` removing one;
 * - `preserve`: the current query, the target's and the `query` option ignored.
 */
export type QueryHandling = 'replace' | 'merge' | 'preserve';
