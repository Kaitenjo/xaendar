/**
 * What the worker in control answers to a page asking whether it runs the same version:
 *
 * - `older`: the page is of a version before the one of the worker;
 * - `same`: the page has the scripts of the version of the worker;
 * - `unknown`: neither the worker nor the version before it has the scripts of the page, which is older when the worker takes over the
 *   page, newer when a server released a version the browser has not installed yet.
 */
export type PageVersion = 'same' | 'older' | 'unknown';
