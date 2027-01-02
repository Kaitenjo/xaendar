import { fromExternal } from '@xaendar/reactivity';
import type { AsyncCheck } from '../../types/async-check.type';
import type { AsyncValidatorOptions } from '../../types/async-validator-options.type';
import type { FormValidator } from '../../types/form-validator.type';
import type { FormValidityErrors } from '../../types/form-validity-errors.type';
import { isEmpty } from '../validators/validators.utils';

/**
 * A value being checked, or checked, while a field holds it.
 */
type Question = {
  /**
   * What the value held when it was asked (see {@link snapshot}).
   */
  readonly held: unknown;
  /**
   * The signal of the answer, `undefined` until it comes.
   */
  readonly answer: () => FormValidityErrors | undefined;
};

/**
 * The answer of a value that passes.
 */
const PASSED: FormValidityErrors = {};

/**
 * Copies what a value holds, to tell later whether it is still the same: the items of a list, a `FileList` or a
 * `FormData`, which a multiple select gives in a new array each time, and a component may change in place.
 *
 * @param value - The value.
 * @returns An array for an iterable object, its items copied too; the value itself otherwise.
 */
function snapshot(value: unknown): unknown {
  return typeof value === 'object' && value !== null && Symbol.iterator in value ? Array.from(value as Iterable<unknown>, snapshot) : value;
}

/**
 * Tells whether two snapshots hold the same.
 *
 * @param first - A snapshot.
 * @param second - Another one.
 * @returns `true` for the same value, or for arrays of the same items.
 */
function isSame(first: unknown, second: unknown): boolean {
  return Array.isArray(first) && Array.isArray(second)
    ? first.length === second.length && first.every((item, index) => isSame(item, second[index]))
    : Object.is(first, second);
}

/**
 * Makes a validator of a check whose answer comes later, as a name only the server knows to be taken. Until the answer
 * the field has the error `pending`, which blocks the submission; then the errors the check answered with, or none.
 *
 * The check is called once the value stays the same for `delay`, and only for a value worth it: not an empty one, nor one
 * in which the field or a validator before this one finds an error, so it goes last in the list. Another value, or the
 * field leaving the page, aborts the signal it received. The signals it reads are not followed.
 *
 * A check that fails lets the value pass, its error being an unhandled rejection of the page: the server, which checks the
 * value again once it is sent, has the last word, and the user would have no way out of a field blocked for good.
 *
 * N.B. Deliberate: a question for each value, never one state for the validator, since fields sharing it, as the rows of a
 * `@for`, would each abort the check of the other, without end. Its answer is a `fromExternal`, which asks when a field
 * starts reading it and stops when none does, so no code is needed for each way of losing interest in a value. An answer
 * outlives its field until another value is asked: a `<fieldset>` disabled while the form is sent would otherwise ask
 * again once enabled, hiding the error of the server behind `pending`. The one of a check that failed is not kept.
 *
 * @example
 * ```ts
 * public readonly checks = [
 *   minLength(3),
 *   asyncValidator(async (value, signal) => {
 *     const response = await fetch(`/api/nicknames/${encodeURIComponent(String(value))}`, { signal });
 *     return response.ok ? { taken: 'This nickname is taken.' } : undefined;
 *   })
 * ];
 * ```
 *
 * @param check - Checks the value.
 * @param options - The delay and the message shown meanwhile.
 * @returns The validator, which several fields can share.
 */
export function asyncValidator(check: AsyncCheck, { delay = 300, message = 'Checking…' }: AsyncValidatorOptions = {}): FormValidator {
  // The values of the fields sharing the validator, one alone most of the times
  const questions = new Set<Question>();
  // The ones among them answered, which no field reads now
  const kept = new Set<Question>();

  /**
   * Asks about a value, as soon as a field reads the answer and until none does: a field holding another value, disabled
   * or out of the page no longer reads it, which aborts the check.
   *
   * @param value - The value.
   * @param held - Its snapshot.
   * @returns The question.
   */
  const ask = (value: unknown, held: unknown): Question => {
    for (const question of kept) {
      questions.delete(question);
    }

    kept.clear();
    let answer: FormValidityErrors | undefined;
    let failed = false;
    const question: Question = {
      held,
      answer: fromExternal(changed => {
        // Also one forgotten, read again by a component which comes back in the page
        questions.add(question);
        kept.delete(question);
        const controller = new AbortController();
        const { signal } = controller;
        const timer = answer ? undefined : setTimeout(async () => {
          let errors: FormValidityErrors | undefined;
          try {
            errors = await check(value, signal);
          } catch (error) {
            if (!signal.aborted) {
              failed = true;
              throw error;
            }
          } finally {
            if (!signal.aborted) {
              answer = errors ?? PASSED;
              changed();
            }
          }
        }, delay);

        return () => {
          clearTimeout(timer);
          controller.abort();
          answer && !failed ? kept.add(question) : questions.delete(question);
        };
      }, () => answer)
    };
    questions.add(question);
    // Before it starts, which adds it back: nothing would remove one read where nothing is followed, as on the server
    queueMicrotask(() => questions.delete(question));
    return question;
  };

  return (value, passes = true) => {
    if (!passes || isEmpty(value)) {
      return undefined;
    }

    const held = snapshot(value);
    const question = Array.from(questions).find(asked => isSame(asked.held, held)) ?? ask(value, held);
    return question.answer() ?? { pending: message };
  };
}
