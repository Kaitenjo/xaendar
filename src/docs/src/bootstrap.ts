import { inject, provideInitializer, provideRoot } from '@xaendar/di';
import { I18nService } from './core/i18n/i18n.service';
import { PagesService } from './core/pages/pages.service';
import { RouterService } from './core/router/router.service';

/*
  The root of the document creates the services the components inject, and its initializers prepare them, so that
  the texts of the current language and the module of the first page are loaded before any component reads them.

  Only the shell is imported here: the template of each component imports the components and directives it
  uses, and the outlet loads each page on demand, so a page is defined, with everything it needs, before it is
  rendered. The components the server rendered hydrate as soon as they are defined, so the texts of the current
  language and the module of the first page are loaded before the shell: the outlet then adopts the page the server
  rendered, instead of its @default.

  The server never sees the hash of the URL, so it renders the home page in English: the shell hydrates with that
  route, adopting every block the server rendered, and only then the router follows the location. The page and the
  texts of the location are loaded meanwhile, so that the outlet displays them at once.
*/

/**
 * What the initializers of the root load, awaited before the shell is imported: an initializer is not awaited.
 */
const loading = new Array<Promise<unknown>>();
provideRoot([
  RouterService,
  I18nService,
  PagesService,
  provideInitializer(() => {
    const router = inject(RouterService);
    const i18n = inject(I18nService);
    loading.push(i18n.start(router), i18n.loadMessages(router.locationRoute().lang));
  }),
  provideInitializer(() => {
    const router = inject(RouterService);
    const pages = inject(PagesService);
    loading.push(pages.loadInitialPage(router.path()), pages.loadPage(router.locationRoute().path));
  })
]);
// The first injection reaches the root, which runs its initializers
const router = inject(document, RouterService);
await Promise.all(loading);
await import('./shell/docs-app/docs-app.xd.component');
router.followLocation();
