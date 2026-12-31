import { defineRoutes } from '@xaendar/router';
import { serverRoutes } from './server.routes';
import { browserRoutes } from './browser.routes';

/**
 * Reads the user of a page, from its request on the server and from its cookies in the browser.
 *
 * @param request - The request, on the server.
 * @returns The user, empty when nobody logged in.
 */
function readUser(request?: Request): string {
  return /user=(\w+)/.exec(request ? request.headers.get('cookie') ?? '' : document.cookie)?.[1] ?? '';
}

export const routes = defineRoutes([
  { path: 'echo', load: async () => (await import('./pages/echo-page.xd.component')).EchoPage },
  { path: 'stream', load: async () => (await import('./pages/stream-page.xd.component')).StreamPage },
  { path: 'api', load: async () => (await import('./pages/api-page.xd.component')).ApiPage },
  { path: 'leaving', load: async () => (await import('./pages/leaving-page.xd.component')).LeavingPage },
  { path: 'floating', load: async () => (await import('./pages/floating-page.xd.component')).FloatingPage },
  { path: 'waiting', load: async () => (await import('./pages/waiting-page.xd.component')).WaitingPage },
  { path: 'big', load: async () => (await import('./pages/big-page.xd.component')).BigPage },
  { path: 'failing', load: async () => (await import('./pages/failing-page.xd.component')).FailingPage },
  { path: 'nested', load: async () => (await import('./pages/nested-page.xd.component')).NestedPage },
  { path: 'html', load: async () => (await import('./pages/html-page.xd.component')).HtmlPage },
  { path: 'css', load: async () => (await import('./pages/css-page.xd.component')).CssPage },
  { path: 'style', load: async () => (await import('./pages/style-page.xd.component')).StylePage },
  { path: 'csp', load: async () => (await import('./pages/csp-page.xd.component')).CspPage },
  { path: 'rows', load: async () => (await import('./pages/rows-page.xd.component')).RowsPage },
  { path: 'pay', load: async () => (await import('./pages/pay-page.xd.component')).PayPage },
  { path: 'form', load: async () => (await import('./pages/form-page.xd.component')).FormPage },
  { path: 'login', load: async () => (await import('./pages/login-page.xd.component')).LoginPage },
  { path: 'head', title: ({ query }) => query['t'] ?? 'head', load: async () => (await import('./pages/login-page.xd.component')).LoginPage },
  {
    path: 'admin',
    load: async () => (await import('./pages/admin-page.xd.component')).AdminPage,
    canActivate: [({ request }) => readUser(request) ? true : '/login'],
    preload: { user: ({ request }) => readUser(request) },
    children: [{ path: ':section', load: async () => (await import('./pages/login-page.xd.component')).LoginPage }]
  },
  { path: 'doc/:id', load: async () => (await import('./pages/doc-page.xd.component')).DocPage, canActivate: [({ params }) => params['id'] === 'mine'] },
  // A guard that takes its time
  { path: 'slow/:answer', load: async () => (await import('./pages/doc-page.xd.component')).DocPage, canActivate: [({ params }) => new Promise<boolean>(resolve => setTimeout(() => resolve(params['answer'] === 'yes'), 150))] },
  // Redirects to what the URL says
  { path: 'guard/:to', load: async () => (await import('./pages/login-page.xd.component')).LoginPage, canActivate: [({ params }) => params['to']!] },
  { path: 'step/:name', load: async () => (await import('./pages/login-page.xd.component')).LoginPage, canActivate: [({ query }) => query['step'] ? true : '?step=1'] },
  { path: 'old/:to', redirectTo: '/:to' },
  { path: 'go/:to', redirectTo: ':to' },
  ...serverRoutes,
  ...browserRoutes,
  { path: '**', load: async () => (await import('./pages/home-page.xd.component')).HomePage }
]);
