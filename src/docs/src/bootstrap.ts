import { provideRoot } from '@xaendar/di';
import { I18nService } from './core/i18n/i18n.service';
import { PagesService } from './core/pages/pages.service';
import { RouterService } from './core/router/router.service';

/*
  The services the components inject are created here and given to the root of the document, so that the texts of
  the current language and the module of the first page are loaded before any component reads them.

  Only the shell is imported here: the template of each component imports the components and directives it
  uses, and the outlet loads each page on demand, so a page is defined, with everything it needs, before it is
  rendered. The components the server rendered hydrate as soon as they are defined, so the texts of the current
  language and the module of the first page are loaded before the shell: the outlet then adopts the page the server
  rendered, instead of its @default.

  The server never sees the hash of the URL, so it renders the home page in English: the shell hydrates with that
  route, adopting every block the server rendered, and only then the router follows the location. The page and the
  texts of the location are loaded meanwhile, so that the outlet displays them at once.
*/
const router = new RouterService();
const i18n = new I18nService();
const pages = new PagesService();
provideRoot([{ token: RouterService, value: router }, { token: I18nService, value: i18n }, { token: PagesService, value: pages }]);
const { lang, path } = router.locationRoute();
await Promise.all([i18n.start(router), pages.loadInitialPage(router.path()), pages.loadPage(path), i18n.loadMessages(lang)]);
await import('./shell/docs-app/docs-app.xd.component');
router.followLocation();
