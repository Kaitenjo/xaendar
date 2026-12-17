import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { provideRouter, Router } from '@xaendar/router';
import { installFakeNavigation, type FakeNavigation } from '@xaendar/router/testing';
import { I18nService } from '../core/i18n/i18n.service';
import { RouterService } from '../core/router/router.service';
import { routerFeatures, routes } from '../core/routes/docs.routes';

/**
 * The root of the document of a spec, started as the bootstrap starts it.
 */
export type DocsRoot = {
  /**
   * The Navigation API the router follows: happy-dom has none.
   */
  readonly navigation: FakeNavigation & Disposable;
  /**
   * The router of `@xaendar/router`.
   */
  readonly docsRouter: Router;
  /**
   * The router of the documentation.
   */
  readonly router: RouterService;
  /**
   * The texts of the documentation.
   */
  readonly i18n: I18nService;
};

/**
 * Starts the root of the document as the bootstrap does, the router on a fake Navigation API showing a path: its guards
 * load the texts of the language and the module of the page before the promise resolves. {@link stopDocs} stops it.
 *
 * @param path - The path shown first, `/en` by default.
 * @returns The root.
 */
export async function startDocs(path = '/en'): Promise<DocsRoot> {
  const navigation = installFakeNavigation(new URL(path, location.origin).href);
  await provideRoot([...provideRouter(routes, ...routerFeatures), RouterService, I18nService]);
  return { navigation, docsRouter: inject(document, Router), router: inject(document, RouterService), i18n: inject(document, I18nService) };
}

/**
 * Stops the root {@link startDocs} started: the router stops following the navigations, the fake Navigation API is
 * removed.
 *
 * @param root - The root.
 */
export function stopDocs(root: DocsRoot): void {
  disposeProviders(document);
  resetRoot();
  root.navigation[Symbol.dispose]();
}
