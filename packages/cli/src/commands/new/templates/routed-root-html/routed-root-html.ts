/**
 * Generates the template of the root component of a project with a router: what every page shares, and the outlet
 * showing the page of the current route.
 *
 * @param componentName - The selector of the root component, shown in the placeholder its spec reads.
 * @returns The HTML template.
 */
export function routedRootHtml(componentName: string): string {
  return `<p>${componentName} works!</p>
<xd-router-outlet />
`;
}
