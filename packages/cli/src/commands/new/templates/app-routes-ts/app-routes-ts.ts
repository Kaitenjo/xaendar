import { toComponentClassName } from '../../../../utils/component-class-name/component-class-name.utils';

/**
 * The folder of `src` holding the pages of a project with a router.
 */
export const PAGES_FOLDER = 'pages';

/**
 * The selector of the page a new project with a router shows at its root.
 */
export const HOME_PAGE = 'home-page';

/**
 * Generates the route of a page: its module is loaded when the route is first shown.
 *
 * @param path - The path of the route (`users/:id`, `''` for the root).
 * @param componentName - The selector of the component of the page, which names its folder and its class.
 * @param folder - The folder holding the one of the component, relative to the table (`./pages`).
 * @returns The route, as an element of the table.
 */
export function pageRoute(path: string, componentName: string, folder: string): string {
  const module = `${folder}/${componentName}/${componentName}.xd.component`;
  return `{ path: '${path.replace(/[\\']/g, '\\$&')}', load: async () => (await import('${module}')).${toComponentClassName(componentName)} }`;
}

/**
 * Generates the content of `src/app.routes.ts`: the table of the routes of the application, which `bootstrap.ts`
 * gives the router, and `entry-server.ts` too in a project rendering on the server, registered for the types of the
 * router (`Register`), which then check the targets of `navigate`, `href` and `@@routerLink` against it.
 *
 * @param routes - The routes of the table (see {@link pageRoute}): the home page of a new project by default.
 * @returns The source of `app.routes.ts`.
 */
export function appRoutesTs(routes: readonly string[] = [pageRoute('', HOME_PAGE, `./${PAGES_FOLDER}`)]): string {
  return `import { defineRoutes } from '@xaendar/router';

export const routes = defineRoutes([
  ${routes.join(',\n  ')}
]);

declare module '@xaendar/router' {
  interface Register {
    readonly routes: typeof routes;
  }
}
`;
}
