/**
 * The options of `asyncValidator`.
 */
export type AsyncValidatorOptions = {
  /**
   * The milliseconds the value must stay the same before the check is called, so that typing asks once: 300 by default.
   */
  readonly delay?: number;
  /**
   * The message of the error `pending`, which the field has until the answer: `Checking…` by default.
   */
  readonly message?: string;
};
