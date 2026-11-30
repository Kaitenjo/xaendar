/**
 * The values of a `@case` resolved for the generated code (see `resolveCaseValues`).
 */
export type ResolvedCaseValues = {
  /**
   * The array literal of the values, each resolved against the scope of the `@switch` (`[__import_Status.Done, 'a']`).
   */
  readonly values: string;
  /**
   * Whether every value is a literal, reading no name: the array is then a constant, else a function of the module
   * returns it.
   */
  readonly constant: boolean;
  /**
   * The identifiers of the variables of the template the values read, `undefined` when they read none.
   */
  readonly variables: readonly number[] | undefined;
};
