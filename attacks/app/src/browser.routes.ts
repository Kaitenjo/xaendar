import { defineRoutes, type GuardContext } from '@xaendar/router';
import { ErrorPage } from './pages/error-page.xd.component';

/**
 * Tells whether a visitor may see an account: user 1 sees their own.
 *
 * @param context - The page asked.
 * @returns Whether the account is the one of user 1.
 */
function isOwn({ params }: GuardContext): boolean {
  return params['id'] === '1';
}

/**
 * The user a guard found once, kept in the memory of the page: a page shown again with its memory finds them still.
 */
let remembered = '';

/**
 * Lets in the visitors with a `user` cookie, remembering them in the browser. On the server the cookie `hold=<ms>` makes it
 * take its time, as one asking another service does.
 *
 * @param context - The page asked.
 * @returns Whether the visitor may see it, or where to send them.
 */
async function isVisitor({ request }: GuardContext): Promise<true | string> {
  if (request) {
    const cookies = request.headers.get('cookie') ?? '';
    const hold = Number(/hold=(\d+)/.exec(cookies)?.[1] ?? 0);
    if (hold) {
      await new Promise(resolve => setTimeout(resolve, hold));
    }

    return /user=\w/.test(cookies) || '/login';
  }

  remembered ||= /user=(\w+)/.exec(document.cookie)?.[1] ?? '';
  return remembered !== '' || '/login';
}

/**
 * The pages of the attacks in the browser.
 */
export const browserRoutes = defineRoutes([
  { path: 'fields', load: async () => (await import('./pages/fields-page.xd.component')).FieldsPage },
  { path: 'directives', load: async () => (await import('./pages/directives-page.xd.component')).DirectivesPage },
  { path: 'holders', load: async () => (await import('./pages/holders-page.xd.component')).HoldersPage },
  { path: 'media', load: async () => (await import('./pages/media-page.xd.component')).MediaPage },
  { path: 'types', load: async () => (await import('./pages/types-page.xd.component')).TypesPage },
  { path: 'long', load: async () => (await import('./pages/long-page.xd.component')).LongPage },
  { path: 'parts', load: async () => (await import('./pages/parts-page.xd.component')).PartsPage },
  { path: 'vault', load: async () => (await import('./pages/admin-page.xd.component')).AdminPage, canActivate: [isVisitor] },
  { path: 'account', load: async () => (await import('./pages/account-page.xd.component')).AccountPage, canActivate: [isVisitor] },
  // The server lets in, not knowing what the browser keeps: the browser decides
  { path: 'local', load: async () => (await import('./pages/admin-page.xd.component')).AdminPage, canActivate: [({ request }) => request !== undefined || typeof document === 'undefined' || localStorage.getItem('token') !== null || '/login'] },
  {
    path: 'ledgers/:id',
    load: async () => (await import('./pages/admin-page.xd.component')).AdminPage,
    canActivate: [isOwn],
    children: [{ path: 'entries/:id', load: async () => (await import('./pages/doc-page.xd.component')).DocPage }]
  },
  {
    path: 'hall',
    load: async () => (await import('./pages/admin-page.xd.component')).AdminPage,
    canActivate: [() => false],
    // Its data are not loaded either
    preload: { user: () => { Object.assign(globalThis, { hall: true }); } },
    children: [{
      path: 'room',
      load: async () => (await import('./pages/doc-page.xd.component')).DocPage,
      canMatch: [() => { throw new Error('The guard of the room failed'); }],
      errorComponent: ErrorPage
    }]
  }
]);
