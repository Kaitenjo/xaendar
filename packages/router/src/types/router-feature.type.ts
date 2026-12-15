import type { ValueProvider } from '@xaendar/di';

/**
 * An option of the router, given to `provideRouter` after the routes: `withComponentInputBinding()`.
 */
export type RouterFeature = ValueProvider<boolean>;
