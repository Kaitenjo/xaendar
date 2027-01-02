/**
 * The name of a flag of `ValidityState`, which the browser sets for an error a validator gives that name.
 *
 * N.B. Deliberate: written out, not `keyof ValidityStateFlags`, so that a program of Node, whose types have no DOM,
 * checks the validators it imports from `@xaendar/forms/validators`.
 */
export type ValidityFlag =
  | 'badInput'
  | 'customError'
  | 'patternMismatch'
  | 'rangeOverflow'
  | 'rangeUnderflow'
  | 'stepMismatch'
  | 'tooLong'
  | 'tooShort'
  | 'typeMismatch'
  | 'valueMissing';
