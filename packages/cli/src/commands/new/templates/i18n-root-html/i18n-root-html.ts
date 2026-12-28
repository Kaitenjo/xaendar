/**
 * Generates the template of the root component of a project with `i18n` (`xd new --i18n`): the placeholder its spec reads,
 * a message of the template marked with `i18n`, and a `@plural` (the messages `xd extract-i18n` writes into the catalogs),
 * then, in a project with a router, the outlet showing the page of the current route.
 *
 * @param componentName - The selector of the root component, shown in the placeholder its spec reads.
 * @param routed - Whether the project has a router, whose outlet the root component holds.
 * @returns The HTML template.
 */
export function i18nRootHtml(componentName: string, routed: boolean): string {
  return `<p>${componentName} works!</p>
<h1 i18n="Title of the welcome page">Welcome to Xaendar!</h1>
@let unread = 3;
<p>
  @plural (unread, 'Number of new messages') {
    @one { You have one new message }
    @other { You have { unread } new messages }
  }
</p>
${routed ? '<xd-router-outlet />\n' : ''}`;
}
