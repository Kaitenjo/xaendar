import type { CHECKED, CLEAN, COMPUTING, DIRTY } from '../costants/computed-flags.constant';

/**
 * The state of a `Computed`, a number kept in its flags.
 */
export type ComputedState = typeof CLEAN | typeof CHECKED | typeof DIRTY | typeof COMPUTING;
