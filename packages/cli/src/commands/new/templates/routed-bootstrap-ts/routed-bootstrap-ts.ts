/**
 * Generates the content of `bootstrap.ts` in a project with a router: the root of the document starts the router on
 * the table of `app.routes.ts`, which loads the page of the current URL, before the root component is imported; the
 * outlet is defined after it, so that it finds its page at once, and adopts the one the server rendered.
 *
 * @param componentName - The selector of the root component, which names its folder and its module.
 * @returns The source of `bootstrap.ts`.
 */
export function routedBootstrapTs(componentName: string): string {
  return `import { provideRoot } from '@xaendar/di';
import { defineRouterOutlet, provideRouter } from '@xaendar/router';
import { routes } from './app.routes';

// The features of the router (withGuards(), withTitle()...) are given after the routes, here and in entry-server.ts
await provideRoot(provideRouter(routes));
await import('./${componentName}/${componentName}.xd.component');
defineRouterOutlet();`;
}
