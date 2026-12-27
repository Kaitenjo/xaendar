import { inject, provideRoot } from '@xaendar/di';
import { defineRouterOutlet, provideRouter, Router } from '@xaendar/router';
import { I18nService } from './core/i18n/i18n.service';
import { LANGS } from './core/i18n/lang.utils';
import { loadMessages, messagesOf } from './core/i18n/messages';
import { RouterService } from './core/router/router.service';
import { loadFirstPage, loadPageOf, routerFeatures, routes } from './core/routes/docs.routes';

/*
  The root of the document starts the router first, whose guards load the texts of the page, the first one included, and
  which loads the module of the page, before the shell is imported: the components the server rendered hydrate as soon
  as they are defined, reading those texts. <xd-router-outlet> is defined after the shell, whose root holds it and gives
  it the router: it then adopts the page the server rendered for the path. Every later navigation goes through the
  router, links included.

  Only the shell is imported here: the template of each component imports the components and directives it uses, and
  the router loads each page on demand. The server knows nothing of the theme the reader chose and renders the dark
  one: the theme follows the document once the shell is hydrated.

  A browser without the Navigation API cannot run the router: the site stays the pages the server rendered, each link
  loading the next one: its texts are loaded here (loadFirstPage), the shell follows the path of the document
  (RouterService.followLocation), reading them, and its navigations load their page; the module of the page is loaded
  (loadPageOf) and the page the server rendered hydrated. When no texts could be loaded, the shell and the error page
  read the English ones; when even those cannot be, nothing is imported and the router stops: the site stays the page
  the server rendered, each link loading its page.
*/
let routed = true;
try {
  await provideRoot([...provideRouter(routes, ...routerFeatures), RouterService, I18nService]);
} catch (error) {
  routed = false;
  console.warn('The documentation runs without its router, each link loading its page:', error);
  try {
    await loadFirstPage(location.pathname);
  } catch (failure) {
    console.error(failure);
  }

  inject(document, RouterService).followLocation();
}

if (!LANGS.some(lang => messagesOf(lang))) {
  try {
    await loadMessages('en');
  } catch (error) {
    console.error('The documentation cannot load its texts: it stays the page the server rendered, each link loading its page.', error);
  }
}

if (LANGS.some(lang => messagesOf(lang))) {
  await import('./shell/docs-app/docs-app.xd.component');
  defineRouterOutlet();
  if (!routed) {
    // The outlet keeps the page of the server, which no router gives it: once its module is loaded, the page is
    // hydrated here, as the outlet would (Symbol.for('xaendar.hydrate'), the method core gives its elements)
    try {
      await loadPageOf(location.pathname);
      const page = document.querySelector('docs-app')?.shadowRoot?.querySelector('xd-router-outlet')?.firstElementChild as
        (Element & Partial<Record<symbol, () => void>>) | null | undefined;
      page?.[Symbol.for('xaendar.hydrate')]?.();
    } catch (error) {
      console.error(error);
    }
  }
} else if (routed) {
  // No shell to show the next pages: the links load them
  inject(document, Router)[Symbol.dispose]();
}
