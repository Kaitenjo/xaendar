import { SSR_OUTLET } from '../../../utils/xaendar-config/xaendar-config.utils';
import { appRoutesTs, HOME_PAGE, PAGES_FOLDER } from '../templates/app-routes-ts/app-routes-ts';
import { entryServerTs } from '../templates/entry-server-ts/entry-server-ts';
import { routedBootstrapTs } from '../templates/routed-bootstrap-ts/routed-bootstrap-ts';
import { routedEntryServerTs } from '../templates/routed-entry-server-ts/routed-entry-server-ts';
import { routedRootHtml } from '../templates/routed-root-html/routed-root-html';
import { serverTs } from '../templates/server-ts/server-ts';
import type { Entry } from '../../../types/entry.type';
import type { ProjectRendering } from '../types/project-rendering.type';

/**
 * A project rendering its pages in the browser only: `index.html` holds the root component, and the application is
 * built into `dist`.
 */
export const CLIENT_RENDERING: ProjectRendering = {
  outDir: '../dist',
  body: componentName => `<${componentName}></${componentName}>`
};

/**
 * A project rendering its pages on the server too: `index.html` holds `<!--xd-ssr-->`, the application of the browser
 * is built into `dist/client`, next to the build of the server, and the project gets `@xaendar/ssr`, its entry
 * (`src/entry-server.ts`), its server (`server.ts`, which needs `@xaendar/common` and the types of Node, and which
 * `tsconfig.json` includes next to `src`) and the scripts running the server and rendering the routes into HTML files.
 */
export const SERVER_RENDERING: ProjectRendering = {
  outDir: '../dist/client',
  body: () => SSR_OUTLET,
  scripts: { 
    prerender: 'xd prerender', 
    serve: 'node server.ts' 
  },
  packages: ['@xaendar/common', '@xaendar/ssr'],
  devDependencies: { '@types/node': '^26.6.6' },
  ssr: { 
    entry: 'src/entry-server', 
    prerender: ['/'] 
  },
  compilerOptions: { types: ['node'] },
  include: ['server.ts'],
  rootFiles: componentName => [{ type: 'file', name: 'server.ts', content: serverTs(componentName) }],
  sourceFiles: componentName => [{ type: 'file', name: 'entry-server.ts', content: entryServerTs(componentName) }]
};

/**
 * The packages of a project with a router, besides the ones of its rendering.
 */
const ROUTER_PACKAGES: readonly string[] = ['@xaendar/di', '@xaendar/router'];

/**
 * The outlet of the router, a plain custom element the templates render without importing it.
 */
const ROUTER_ELEMENTS: readonly string[] = ['xd-router-outlet'];

/**
 * Generates the files of `src` a router adds: the table of the routes, and the page it shows at the root, in the
 * folder of the pages.
 *
 * @returns The files.
 */
function routeFiles(): Entry[] {
  return [
    { type: 'file', name: 'app.routes.ts', content: appRoutesTs() },
    { type: 'directory', name: PAGES_FOLDER, children: [{ type: 'generateComponent', name: HOME_PAGE }] }
  ];
}

/**
 * A project rendering in the browser only, with a router (`xd new --routing`): it gets `@xaendar/router` and
 * `@xaendar/di`, `src/app.routes.ts` and its home page, `bootstrap.ts` starts the router and the root component holds
 * the outlet, which `xaendar.json` declares among its `customElements`.
 */
export const ROUTED_CLIENT_RENDERING: ProjectRendering = {
  ...CLIENT_RENDERING,
  packages: ROUTER_PACKAGES,
  customElements: ROUTER_ELEMENTS,
  bootstrap: routedBootstrapTs,
  rootTemplate: routedRootHtml,
  sourceFiles: routeFiles
};

/**
 * A project rendering on the server too, with a router (`xd new --ssr --routing`): as {@link ROUTED_CLIENT_RENDERING},
 * and its entry starts the router of each page and exports the routes, every one of which `xd prerender` renders.
 */
export const ROUTED_SERVER_RENDERING: ProjectRendering = {
  ...SERVER_RENDERING,
  packages: [...SERVER_RENDERING.packages!, ...ROUTER_PACKAGES],
  customElements: ROUTER_ELEMENTS,
  ssr: { ...SERVER_RENDERING.ssr!, prerender: true },
  bootstrap: routedBootstrapTs,
  rootTemplate: routedRootHtml,
  sourceFiles: componentName => [{ type: 'file', name: 'entry-server.ts', content: routedEntryServerTs(componentName) }, ...routeFiles()]
};
