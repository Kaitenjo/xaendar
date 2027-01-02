import { whenStable } from '@xaendar/core/testing';
import { membersOf } from '@xaendar/internals/dom';
import { formFieldHarness, type FormFieldHarness } from './form-field.harness';

/**
 * The harness of a native form (see {@link formHarness}): the harnesses of its fields, its submission and its reset as
 * the user starts them, then `whenStable()`.
 */
export type FormHarness = {
  /**
   * The form.
   */
  readonly form: HTMLFormElement;
  /**
   * Gives the harness of a field of the form: the first element with that `name`, else the first one the selector
   * matches, among the descendants of the form.
   *
   * @param nameOrSelector - The `name` of the field, or a selector.
   * @returns The harness of the field.
   * @throws If no element of the form has that name nor matches it, or when `@@formField` is not applied to it.
   */
  field(nameOrSelector: string): FormFieldHarness;
  /**
   * Submits the form as the user does (`requestSubmit()`): the browser checks the validity of its fields first, the
   * component ones included, and dispatches no `submit` while one is invalid, or `@@formState` stops it. Then waits for
   * `whenStable()`, not for the answer of the `send` of `@@formState`. A listener of the application
   * prevents the submission, or the environment submits the form as a browser does: happy-dom loads its `action`.
   *
   * @returns The `submit` event, `null` when an invalid field blocked the submission.
   */
  submit(): Promise<SubmitEvent | null>;
  /**
   * Resets the form as its reset button does: the fields take their first values back, and `@@formField` makes them
   * untouched and pristine, in a task, which `whenStable()` waits for (unless fake timers hold the `setTimeout` of the
   * environment). Then waits for `whenStable()`.
   */
  reset(): Promise<void>;
  /**
   * Tells whether the browser would submit the form: `checkValidity()`, which dispatches `invalid` on each invalid field,
   * as the browser does, and touches none.
   *
   * @returns `true` when every field of the form is valid.
   */
  valid(): boolean;
};

/**
 * Creates the harness of a native form whose fields apply `@@formField`: a test fills it through the harnesses of its
 * fields, then submits or resets it as the user does.
 *
 * In happy-dom the component fields need `installFakeElementInternals()` of `@xaendar/core/testing`, installed before
 * the form is mounted: without `ElementInternals` they block no submission and the reset leaves them as they are.
 *
 * @example
 * ```ts
 * const form = formHarness(fixture.query('form')!);
 *
 * expect(await form.submit()).toBeNull();
 * await form.field('name').type('Ada');
 * expect(form.valid()).toBe(true);
 * expect(await form.submit()).not.toBeNull();
 * ```
 *
 * @param form - The form.
 * @returns The harness.
 */
export function formHarness(form: HTMLFormElement): FormHarness {
  const members = membersOf(form);
  return {
    form,
    field: nameOrSelector => formFieldHarness(findField(form, nameOrSelector)),
    submit: async () => {
      let submitted: SubmitEvent | null = null;
      const listener = (event: SubmitEvent) => {
        submitted = event;
      };
      members.addEventListener('submit', listener);
      try {
        members.requestSubmit();
      } finally {
        members.removeEventListener('submit', listener);
      }

      await whenStable();
      return submitted;
    },
    reset: async () => {
      members.reset();
      await whenStable();
    },
    valid: () => members.checkValidity()
  };
}

/**
 * Finds a field of a form by its `name`, else by a selector.
 *
 * @param form - The form.
 * @param nameOrSelector - The `name` of the field, or a selector.
 * @returns The field.
 * @throws If no element of the form has that name nor matches it.
 */
function findField(form: HTMLFormElement, nameOrSelector: string): Element {
  const members = membersOf(form);
  let found: Element | null | undefined = Array.from(members.querySelectorAll('[name]')).find(element => element.getAttribute('name') === nameOrSelector);
  if (!found) {
    try {
      found = members.querySelector(nameOrSelector);
    } catch {
      // Not a selector: a name no field has
    }
  }

  if (!found) {
    throw new Error(`formHarness: no field of the form is named "${nameOrSelector}" nor matches it`);
  }

  return found;
}
