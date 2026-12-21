import type { EnvironmentOptions, HookHandler, Plugin } from 'vite';

/**
 * Vite plugin `configEnvironment` hook: defines `__XAENDAR_SERVER__` for each environment, `false` for the one of the
 * browser and `true` for the ones of the server (the consumer of the environment, the one named `client` being of the
 * browser by default). `@xaendar/router` reads it (`SERVER`): the bundle of the browser leaves out what renders the page
 * of a request, its start on the URL of the request, its response and the transfer of what the guards decided.
 *
 * N.B. Nothing is defined under Vitest, whose environments are not the ones of the application: a spec rendering a page
 * on the server may run in the one of the browser (happy-dom), and keeps the whole router.
 *
 * @returns The `configEnvironment` hook handler.
 */
export function createConfigEnvironmentHook(): NonNullable<HookHandler<Plugin['configEnvironment']>> {
  return function configEnvironment(name, config): EnvironmentOptions | undefined {
    if (process.env.VITEST) {
      return undefined;
    }

    const consumer = config.consumer ?? (name === 'client' ? 'client' : 'server');
    return { define: { __XAENDAR_SERVER__: consumer === 'client' ? 'false' : 'true' } };
  };
}
