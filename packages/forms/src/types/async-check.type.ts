import type { FormValidityErrors } from './form-validity-errors.type';

/**
 * A check whose answer comes later, as the one of a server, given to `asyncValidator`: it receives the value of the
 * field, and a signal aborted once the answer no longer matters, to give `fetch`. It answers with the errors by name with
 * their message, or with `undefined` when the value passes.
 */
export type AsyncCheck = (value: unknown, signal: AbortSignal) => Promise<FormValidityErrors | undefined>;
