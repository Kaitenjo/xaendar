/**
 * The names of the events of a target, suggested from its `on…` properties. Any other name is accepted.
 *
 * @template Target - The type of the target.
 */
export type EventName<Target> = { [Key in keyof Target]-?: Key extends `on${infer Name}` ? Name : never }[keyof Target] | (string & {});
