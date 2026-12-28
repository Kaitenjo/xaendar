import type * as core from '@xaendar/core/devtools';
import type * as di from '@xaendar/di/devtools';

/**
 * `@xaendar/core/devtools`, the copy of the application.
 */
export type CoreRuntime = typeof core;

/**
 * `@xaendar/di/devtools`, the copy of the application.
 */
export type DiRuntime = typeof di;

/**
 * The runtime of the application: `@xaendar/core/devtools`, and `@xaendar/di/devtools` when it uses `@xaendar/di`.
 */
export type Runtime = readonly [core: CoreRuntime, di?: DiRuntime];
