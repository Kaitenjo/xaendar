import { provideRoot } from '@xaendar/di';
import { defineRouterOutlet, provideRouter } from '@xaendar/router';
import { I18nService } from './core/i18n/i18n.service';
import { LANGS } from './core/i18n/lang.utils';
import { loadMessages, messagesOf } from './core/i18n/messages';
import { RouterService } from './core/router/router.service';
import { routerOptions, routes } from './core/routes/docs.routes';

/*
  The root of the document starts the router, whose guards load the texts of the language of the path and the module
  of its page, before the shell is imported: the components the server rendered hydrate as soon as they are defined,
  and <xd-router-outlet> then adopts the page the server rendered for the path. Every later navigation goes through the
  router, links included.

  Only the shell is imported here: the template of each component imports the components and directives it uses, and
  the router loads each page on demand. The server knows nothing of the theme the reader chose and renders the dark
  one: the theme follows the document once the shell is hydrated.

  A browser without the Navigation API cannot run the router: the site stays the pages the server rendered, each link
  loading the next one, the shell in English. The shell and the error page then read the English texts, as when the
  texts of the language of the first path cannot be loaded.
*/
defineRouterOutlet();
try {
  await provideRoot([...provideRouter(routes, routerOptions), RouterService, I18nService]);
} catch (error) {
  console.warn('The documentation runs without its router, each link loading its page:', error);
}

if (!LANGS.some(lang => messagesOf(lang))) {
  await loadMessages('en');
}

await import('./shell/docs-app/docs-app.xd.component');
