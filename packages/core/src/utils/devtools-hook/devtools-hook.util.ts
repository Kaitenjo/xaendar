import { _DEVTOOLS } from '@xaendar/reactivity';
import type { DevtoolsHook } from '../../types/devtools/devtools-hook.type';

/**
 * What the devtools listen to: the object they gave the page before the application, which `@xaendar/reactivity` reads for
 * the runs of the effects, whose other members the runtime calls. It reads them only under `DEV_MODE`, so that a build
 * for production holds neither the object nor the calls.
 *
 * N.B. Deliberate: the same object, not one read again: without devtools each would be another empty one, and a listener
 * set on it would hear only half of the application.
 */
export const DEVTOOLS: DevtoolsHook = _DEVTOOLS as DevtoolsHook;
