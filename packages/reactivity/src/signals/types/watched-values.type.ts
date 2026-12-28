import type { NoArgsFunction } from '@xaendar/types';

/**
 * The values of the sources `watch` watches together, in their order.
 *
 * @template Sources - The type of the sources.
 */
export type WatchedValues<Sources extends readonly NoArgsFunction<unknown>[]> = { -readonly [Index in keyof Sources]: ReturnType<Sources[Index]> };
