import type { RouterFeature } from '../../types/router-feature.type';

/**
 * Makes the title of the document from the title of the route shown, as a template: the name of the application after
 * the one of the page.
 *
 * @param title - Gives the title of the document from the one of the route.
 * @returns The feature, for `provideRouter`.
 * @example
 * provideRouter(routes, withTitle(title => `${title} · Acme`));
 */
export function withTitle(title: (title: string) => string): RouterFeature {
  return { order: 14, options: { title } };
}
