import { provideRoot } from '@xaendar/di';
import { setLocale, startI18n } from '@xaendar/i18n';
import { defineRouterOutlet, provideRouter, withBases } from '@xaendar/router';
import catalogs from 'virtual:xaendar-i18n';

// The language of the page and its catalog, before any module of the application is imported
await startI18n(catalogs);
const { routes } = await import('./app.routes');

// /en/ and /it/ are the same application: the language changes before the page of the other base shows
await provideRoot(provideRouter(routes, withBases(catalogs.bases!, setLocale)));
await import('./shop-root/shop-root.xd.component');
defineRouterOutlet();
