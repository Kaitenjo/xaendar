/**
 * Where a query looks for what it holds, which is what it observes too:
 * - `root`: the Shadow DOM of its component;
 * - `children`: the children of the element of its component, in the content passed to it;
 * - `descendants`: the children of the element and their descendants.
 */
export type QueryScope = 'root' | 'children' | 'descendants';
