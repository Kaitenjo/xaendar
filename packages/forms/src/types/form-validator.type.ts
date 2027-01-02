import type { FormValidityErrors } from './form-validity-errors.type';

/**
 * A validator, as Angular's: a function receiving the value of the field and returning its errors, by name with their
 * message, or `undefined` when the value passes. The signals it reads are followed: when one changes, the validity is
 * computed again. Its second parameter is `false` when the field itself, or a validator before this one, has found an error
 * in the value already: what costs, as a request, can wait for a value that passes the rest.
 */
export type FormValidator = (value: unknown, passes?: boolean) => FormValidityErrors | undefined;
