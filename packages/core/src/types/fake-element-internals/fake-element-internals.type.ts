/**
 * The `ElementInternals` `installFakeElementInternals` gives a component where the DOM has none (happy-dom), with what
 * the component gave its form, which a browser keeps to itself: a spec reads it through the `internals` of
 * `FormAssociatedDirective`, cast to this type.
 */
export type FakeElementInternals = ElementInternals & {
  /**
   * The value the component gave its form with `setFormValue`, `null` before it gives one: the entry the browser puts
   * into the `FormData` of the form, which happy-dom leaves out.
   */
  readonly formValue: File | string | FormData | null;
  /**
   * The state the component gave its form with `setFormValue`, its value when it gave none: what the browser gives back
   * to `formStateRestoreCallback`.
   */
  readonly formState: File | string | FormData | null;
};
