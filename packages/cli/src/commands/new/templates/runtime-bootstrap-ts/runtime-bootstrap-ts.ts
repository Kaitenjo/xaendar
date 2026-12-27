/**
 * Generates the content of `src/bootstrap.ts` in a project speaking every language in one build (`xd new --i18n runtime`):
 * the language is chosen and its catalog loaded (`startI18n`, given the languages of `virtual:xaendar-i18n`) before any module
 * of the application is imported, so that its first page is in that language.
 *
 * With a router the page of each language has its own `<base>` and its own `lang`, which `startI18n` reads, and the router moves
 * from the path of one to the path of another in place (`withBases`), entering the language of the path (`setLocale`). Without
 * one every language has the same URLs: the server writes the `lang` of the page, from the cookie the root component writes; in
 * a project rendering in the browser only the language is the one the root component remembers, else the first one of the
 * browser the application has.
 *
 * @param componentName - The selector of the root component, which names its folder and its module.
 * @param routed - Whether the project has a router.
 * @param server - Whether the project renders its pages on the server too.
 * @returns The source of `bootstrap.ts`.
 */
export function runtimeBootstrapTs(componentName: string, routed: boolean, server: boolean): string {
  if (routed) {
    return `import { provideRoot } from '@xaendar/di';
import { setLocale, startI18n } from '@xaendar/i18n';
import { defineRouterOutlet, provideRouter, withBases } from '@xaendar/router';
import catalogs from 'virtual:xaendar-i18n';

// The language of the page (the lang of its <html>) and its catalog, before any module of the application is imported
await startI18n(catalogs);
const { routes } = await import('./app.routes');

// withBases(): the paths of the languages, /en/ and /it/, whose links and switchBase() change the language in place.
// The features of the router (withGuards(), withTitle()...) are given after the routes, here and in entry-server.ts
await provideRoot(provideRouter(routes, withBases(catalogs.bases!, setLocale)));
await import('./${componentName}/${componentName}.xd.component');
defineRouterOutlet();
`;
  }

  return `import { startI18n } from '@xaendar/i18n';
import catalogs from 'virtual:xaendar-i18n';

${server
    ? `// The language of the page (the lang of its <html>, which the server writes) and its catalog, before any component is imported
await startI18n(catalogs);`
    : `// The language chosen in the root component, else the first of the browser the application has, and its catalog, before any component is imported
await startI18n(catalogs, { locale: [localStorage.getItem('locale'), ...navigator.languages] });`}
await import('./${componentName}/${componentName}.xd.component');
`;
}
