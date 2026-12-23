/**
 * A value of the application, as the panel shows it: never the value itself, which stays in the page.
 */
export type ValueView = {
  /**
   * What the value is.
   */
  readonly type: 'string' | 'number' | 'boolean' | 'bigint' | 'symbol' | 'null' | 'undefined' | 'function' | 'object' | 'signal' | 'error';
  /**
   * The value in one line: a string as it is written in the code, an object by its class and its first members.
   */
  readonly text: string;
  /**
   * Whether it has members to show.
   */
  readonly expandable: boolean;
  /**
   * Its members, when the panel asked for them.
   */
  readonly entries?: readonly ValueEntry[];
  /**
   * How many members are left out of {@link entries}.
   */
  readonly more?: number;
};

/**
 * A member of a value.
 */
export type ValueEntry = {
  /**
   * The name of the member, or its index.
   */
  readonly name: string;
  /**
   * Its value.
   */
  readonly value: ValueView;
};
