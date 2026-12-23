import type { DevtoolsHook } from '../../types/devtools/devtools-hook.type';

/**
 * What the devtools listen to, empty until they start. The runtime reads it only under `DEV_MODE`, so that a build for
 * production holds neither the object nor the calls.
 *
 * N.B. Deliberate: an object whose members are read where the runtime calls them, never a function called at each run
 * of an effect: with the devtools closed an application in development pays a read of a property.
 */
export const DEVTOOLS: DevtoolsHook = {};

/**
 * Sets what the devtools listen to, in place of what they listened to before.
 *
 * @param hook - The members to listen to: the ones left out are no longer called.
 */
export function setDevtoolsHook({ effect, connection, mismatch }: DevtoolsHook): void {
  Object.assign(DEVTOOLS, { effect, connection, mismatch });
}
