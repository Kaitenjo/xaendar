import type { ResolvedConfig } from 'vite';

/**
 * The changes of the files so far, counted: a resolver created before the last one may remember what is no longer true.
 */
let changes = 0;

/**
 * Makes the resolvers Vite creates from a configuration, the one of the `@use` and the `@import` of the stylesheets above
 * all, look for the files again after any of them changes (see {@link invalidateResolvedPaths}).
 *
 * N.B. Vite keeps those resolvers as long as the configuration, tells them no change of a file, and they remember the
 * paths that led to none: a stylesheet importing one not created yet would fail until the dev server restarts. Called
 * before Vite creates them, in the `configResolved` hook.
 *
 * @param config - The configuration of Vite, whose `createResolver` is replaced.
 */
export function refreshResolvers(config: ResolvedConfig): void {
  const { createResolver } = config;
  const refreshed: ResolvedConfig['createResolver'] = options => {
    let resolver = createResolver.call(config, options);
    let created = changes;
    return (...args) => {
      if (created !== changes) {
        created = changes;
        resolver = createResolver.call(config, options);
      }

      return resolver(...args);
    };
  };

  Object.assign(config, { createResolver: refreshed });
}

/**
 * Tells the resolvers of Vite that a file was created, changed or deleted (see {@link refreshResolvers}).
 */
export function invalidateResolvedPaths(): void {
  changes++;
}
