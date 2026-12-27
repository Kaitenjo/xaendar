/**
 * Matches the module the signals were imported from before they had a package of their own, `@xaendar/reactivity`: every
 * application with a state imported it, so the build tells where its exports are.
 */
export const REMOVED_SIGNALS_MODULE_RE = /^@xaendar\/core\/signals$/;
