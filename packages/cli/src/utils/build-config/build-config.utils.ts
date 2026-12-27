import { type ResolvedConfig, resolveConfig } from 'vite';

/**
 * Reads the Vite configuration of the project in the working directory as `xd build` builds it, to know its folders and its
 * `base`: in the mode `production`, whose configuration may name others.
 *
 * It gives Vite `production` as the `NODE_ENV` of a shell setting none, too: Vite writes the one it chooses in the environment of the
 * process, `development` by default, where the builds run after it would find it (`import.meta.env.DEV`, the packages holding
 * a build for development).
 *
 * @returns A promise resolving to the configuration.
 */
export function resolveBuildConfig(): Promise<ResolvedConfig> {
  return resolveConfig({}, 'build', 'production', 'production');
}
