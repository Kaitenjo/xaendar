import { HttpClient } from '@xaendar/http';
import { defineRoutes, type CanActivate, type GuardContext } from '@xaendar/router';
import { Visit } from './server.services';

/**
 * The headers of a page a shared cache may keep.
 */
const SHARED = { 'Cache-Control': 'public, s-maxage=600' };

/**
 * Asks the API who the visitor is and leaves the answer in a service, with the request the URL describes.
 *
 * @param context - The page asked.
 * @returns `true`: every visitor may see it.
 */
const learn: CanActivate = async ({ inject, query }) => {
  inject(Visit).answer = await inject(HttpClient).json({
    url: query['path'] ?? 'api/me',
    credentials: query['guest'] ? 'omit' : 'same-origin',
    headers: query['tongue'] ? { 'accept-language': query['tongue'] } : {}
  });
  return true;
};

/**
 * Renews the session of the visitor by itself, without the API.
 *
 * @param context - The page asked, or preloaded.
 * @returns `true`: every visitor may see it.
 */
const renew = ({ response }: Pick<GuardContext, 'response'>): boolean => {
  response?.headers.append('Set-Cookie', 'session=renewed; Path=/');
  return true;
};

/**
 * Gives an object as deep as the data of a hostile user.
 *
 * @returns The object.
 */
function nest(): unknown {
  let value: unknown = 'deepest';
  for (let depth = 0; depth < 20_000; depth++) {
    value = [value];
  }

  return value;
}

/**
 * The pages only the attacks on the server open.
 */
export const serverRoutes = defineRoutes([
  { path: 'shared/page', headers: SHARED, load: async () => (await import('./pages/api-page.xd.component')).ApiPage },
  { path: 'shared/cdn', headers: { 'Cache-Control': 'private', 'CDN-Cache-Control': 'max-age=600' }, load: async () => (await import('./pages/api-page.xd.component')).ApiPage },
  { path: 'shared/surrogate', headers: { 'Cache-Control': 'private', 'Surrogate-Control': 'max-age=600' }, load: async () => (await import('./pages/api-page.xd.component')).ApiPage },
  { path: 'shared/nginx', headers: { 'Cache-Control': 'private', 'X-Accel-Expires': '600' }, load: async () => (await import('./pages/api-page.xd.component')).ApiPage },
  { path: 'shared/late', headers: SHARED, load: async () => (await import('./pages/late-page.xd.component')).LatePage },
  { path: 'shared/preload', headers: SHARED, preload: { me: ({ inject }) => inject(HttpClient).json('api/me') }, load: async () => (await import('./pages/visit-page.xd.component')).VisitPage },
  { path: 'shared/guard', headers: { ...SHARED, 'CDN-Cache-Control': 'max-age=600', 'Surrogate-Control': 'max-age=600', 'X-Accel-Expires': '600' }, canActivate: [learn], load: async () => (await import('./pages/visit-page.xd.component')).VisitPage },
  { path: 'shared/cookie/guard', headers: SHARED, canActivate: [renew], load: async () => (await import('./pages/login-page.xd.component')).LoginPage },
  { path: 'shared/cookie/preload', headers: SHARED, preload: { renewed: renew }, load: async () => (await import('./pages/login-page.xd.component')).LoginPage },
  {
    path: 'shared/varied',
    headers: { ...SHARED, Vary: 'Authorization' },
    preload: { user: ({ request }) => request?.headers.get('authorization') },
    load: async () => (await import('./pages/visit-page.xd.component')).VisitPage
  },
  {
    path: 'shared/layout',
    headers: SHARED,
    load: async () => (await import('./pages/layout-page.xd.component')).LayoutPage,
    children: [{ path: 'page', load: async () => (await import('./pages/login-page.xd.component')).LoginPage }]
  },
  {
    path: 'shared/section',
    headers: { ...SHARED, 'CDN-Cache-Control': 'max-age=600', 'X-Accel-Expires': '600' },
    children: [{
      path: 'page',
      canActivate: [({ request }) => /user=/.test(request?.headers.get('cookie') ?? '') ? true : '/login'],
      preload: { user: ({ request }) => request?.headers.get('cookie') },
      load: async () => (await import('./pages/visit-page.xd.component')).VisitPage
    }]
  },
  // The guard has the session of the visitor renewed, then the page does what the URL says
  { path: 'renew/:how', headers: SHARED, canActivate: [learn], load: async () => (await import('./pages/renew-page.xd.component')).RenewPage },
  {
    path: 'accounts/:id',
    canActivate: [({ params, request }) => new RegExp(`user=${params['id']}(?!\\w)`).test(request?.headers.get('cookie') ?? '')],
    children: [{ path: 'invoices/:id', load: async () => (await import('./pages/tongue-page.xd.component')).TonguePage }]
  },
  {
    path: 'closed',
    canActivate: [() => false],
    preload: { user: ({ inject }) => inject(HttpClient).json('api/closed') },
    load: async () => (await import('./pages/layout-page.xd.component')).LayoutPage,
    children: [{
      path: 'child',
      canMatch: [() => { throw new Error('The guard of the child fails'); }],
      errorComponent: class extends HTMLElement {},
      load: async () => (await import('./pages/login-page.xd.component')).LoginPage
    }]
  },
  // The address the page itself asks, where no API answers it
  { path: 'api/me', load: async () => (await import('./pages/layout-page.xd.component')).LayoutPage },
  { path: 'deep', preload: { value: nest }, load: async () => (await import('./pages/login-page.xd.component')).LoginPage },
  { path: 'failing/:name', load: async () => (await import('./pages/failing-page.xd.component')).FailingPage },
  { path: 'kept', load: async () => (await import('./pages/kept-page.xd.component')).KeptPage },
  { path: 'chain', load: async () => (await import('./pages/chain-page.xd.component')).ChainPage },
  { path: 'member', load: async () => (await import('./pages/member-page.xd.component')).MemberPage },
  { path: 'forgetful', load: async () => (await import('./pages/forgetful-page.xd.component')).ForgetfulPage },
  { path: 'tongue', load: async () => (await import('./pages/tongue-page.xd.component')).TonguePage },
  { path: 'tabs', load: async () => (await import('./pages/tabs-page.xd.component')).TabsPage },
  { path: 'hosts', load: async () => (await import('./pages/hosts-page.xd.component')).HostsPage },
  { path: 'values', load: async () => (await import('./pages/values-page.xd.component')).ValuesPage }
]);
