import type { LiteralUnion } from '@xaendar/types';

/**
 * The names of the events of a target, suggested from its `on…` properties. Any other name is accepted.
 *
 * @template Target - The type of the target.
 */
export type EventName<Target> = LiteralUnion<{ [Key in keyof Target]-?: Key extends `on${infer Name}` ? Name : never }[keyof Target]>;
