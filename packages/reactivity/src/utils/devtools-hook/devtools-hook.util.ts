import type { EffectDevtoolsHook } from '../../types/effect-devtools-hook.type';
import { DEV_MODE } from '../dev-mode/dev-mode.util';

/**
 * What the devtools listen to: the object they gave the page before the application, whose members they set and remove
 * as they need them, empty in a page without devtools. The runtime reads it only under `DEV_MODE`, so that a build for
 * production holds neither the object nor the calls.
 *
 * N.B. Deliberate: an object whose members are read where the runtime calls them, never a function called at each run
 * of an effect: with the devtools closed an application in development pays a read of a property. It is read from the
 * page, not set through an import: the devtools start before the application, whose `loadSignals()` this package needs
 * to be evaluated.
 */
export const DEVTOOLS: EffectDevtoolsHook = (DEV_MODE && (globalThis as { __XAENDAR_DEVTOOLS__?: { hook: EffectDevtoolsHook } }).__XAENDAR_DEVTOOLS__?.hook) || {};
