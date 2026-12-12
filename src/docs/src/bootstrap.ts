import { inject, provideInitializer, provideRoot } from '@xaendar/di';
import { I18nService } from './core/i18n/i18n.service';
import { PagesService } from './core/pages/pages.service';
import { RouterService } from './core/router/router.service';
import { ThemeService } from './core/theme/theme.service';

/*
  The root of the document creates the services the components inject, and its initializer prepares them, so that
  the texts of the current language and the module of the first page are loaded before any component reads them.

  Only the shell is imported here: the template of each component imports the components and directives it
  uses, and the outlet loads each page on demand, so a page is defined, with everything it needs, before it is
  rendered. The components the server rendered hydrate as soon as they are defined, so the texts of the current
  language and the module of the first page are loaded before the shell: the outlet then adopts the page the server
  rendered, instead of its @default.

  The server never sees the hash of the URL, so it renders the home page in English: the shell hydrates with that
  route, adopting every block the server rendered, and only then the router follows the location. The page and the
  texts of the location are loaded meanwhile, so that the outlet displays them at once. Likewise the server knows
  nothing of the theme the reader chose and renders the dark one: the theme follows the document once the shell is
  hydrated.
*/

// The root starts at once, calling its initializer: the shell is imported once it is over
await provideRoot([
  RouterService,
  I18nService,
  PagesService,
  provideInitializer(async () => {
    const router = inject(RouterService);
    const i18n = inject(I18nService);
    const pages = inject(PagesService);
    const { lang, path } = router.locationRoute();
    await Promise.all([i18n.start(router), pages.loadInitialPage(router.path()), pages.loadPage(path), i18n.loadMessages(lang)]);
  })
]);
await import('./shell/docs-app/docs-app.xd.component');
inject(document, RouterService).followLocation();
inject(document, ThemeService).followDocument();
