import { defaultClientConditions, defaultServerConditions, type EnvironmentOptions, type HookHandler, type Plugin } from 'vite';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';

/**
 * The condition the `exports` of the package of a library rendering on the server give its code for the server to (see
 * `createLibraryPackageJson`).
 */
const SERVER_CONDITION = 'xaendar-server';

/**
 * The condition telling the packages of Xaendar that the plugin defines their flags (`__XAENDAR_DEV__`,
 * `__XAENDAR_SERVER__`): they read what it defines, never what the other conditions tell the bundlers without it
 * (`production` and `browser` turn them off, see `schematics/src/lib/build-flags.ts`).
 */
const FLAGS_CONDITION = 'xaendar-flags';

/**
 * Vite plugin `configEnvironment` hook: defines `__XAENDAR_SERVER__` for each environment, `false` for the one of the
 * browser and `true` for the ones of the server (the consumer of the environment, the one named `client` being of the
 * browser by default). `@xaendar/router` reads it (`SERVER`): the bundle of the browser leaves out what renders the page
 * of a request, its start on the URL of the request, its response and the transfer of what the guards decided.
 *
 * When the project, or the library built, renders on the server, the environments of the server import the compiled
 * libraries by the code they hold for it (the condition {@link SERVER_CONDITION}, before the ones of the environment):
 * the one of the browser creates nodes and stylesheets Node does not have. Every environment has {@link FLAGS_CONDITION}.
 *
 * N.B. Nothing is defined under Vitest, whose environments are not the ones of the application: a spec rendering a page
 * on the server may run in the one of the browser (happy-dom, the browser mode), and keeps the whole router.
 *
 * @param state - The shared plugin state, with the rendering on the server and the library built.
 * @returns The `configEnvironment` hook handler.
 */
export function createConfigEnvironmentHook(state: Pick<XaendarPluginState, 'ssr' | 'library'>): NonNullable<HookHandler<Plugin['configEnvironment']>> {
  return function configEnvironment(name, config, { isSsrTargetWebworker }): EnvironmentOptions {
    const isServer = (config.consumer ?? (name === 'client' ? 'client' : 'server')) === 'server';
    const conditions = isServer && (state.ssr || state.library?.ssr) ? [SERVER_CONDITION, FLAGS_CONDITION] : [FLAGS_CONDITION];
    if (!config.resolve?.conditions) {
      // Vite adds these to the conditions the configuration lists, which replace its own: they are given here without any
      conditions.push(...isServer && !isSsrTargetWebworker ? defaultServerConditions : defaultClientConditions);
    }

    return { ...!process.env.VITEST && { define: { __XAENDAR_SERVER__: `${isServer}` } }, resolve: { conditions } };
  };
}
